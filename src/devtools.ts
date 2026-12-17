/**
 * Resolve how to launch the SiYuan developer tools stdio MCP server. The plugin prefers an explicit entry path,
 * then `SIYUAN_DEVTOOLS_MCP_ENTRY`, then an installed `siyuan-devtools` package, and finally falls back to npx.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { DEVTOOLS_ENTRY_ENV, type TestSuccess } from './shared.ts'
import { SiYuanError } from './siyuan.ts'

/** Launch parameters for the developer tools MCP child process. */
export interface DevtoolsLaunch {
  /** Executable used to start the server. */
  command: string
  /** Arguments passed to the executable. */
  args: string[]
  /** Child environment; selects the desktop client target explicitly. */
  env: Record<string, string>
}

/** Options accepted by {@link resolveDevtoolsLaunch}; tests can replace filesystem and package lookups. */
export interface ResolveDevtoolsOptions {
  /** Entry path configured in the settings page or empty. */
  entry?: string
  /** Process environment inspected for {@link DEVTOOLS_ENTRY_ENV}. */
  env?: NodeJS.ProcessEnv
  /** File existence probe. */
  exists?: (path: string) => boolean
  /** Optional package resolver returning the built MCP entry. */
  resolvePackage?: () => string | undefined
}

function fromEntry(entry: string | undefined): DevtoolsLaunch | undefined {
  const trimmed = entry?.trim() ?? ''
  if (trimmed === '') return undefined
  return {
    command: process.execPath,
    args: [trimmed],
    env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
  }
}

function resolveInstalledEntry(exists: (path: string) => boolean): string | undefined {
  try {
    const require = createRequire(import.meta.url)
    const packageJson = require.resolve('siyuan-devtools/package.json')
    const entry = join(dirname(packageJson), 'dist', 'bin', 'siyuan-devtools-mcp.js')
    return exists(entry) ? entry : undefined
  } catch {
    return undefined
  }
}

const PROBE_TIMEOUT_MS = 15_000
const PROBE_MAX_TOOL_NAMES = 4096
const PROBE_MAX_PAGES = 64

/**
 * Probe the configured developer tools stdio MCP server through the shared MCP client host. The probe only
 * performs the MCP handshake and tool discovery; it does not launch or attach to the SiYuan desktop client.
 * @param host - official MCP client host service (`ctx.mcpClientHost`).
 * @param options - draft entry path and optional caller signal.
 * @returns server version, when reported, and the number of exposed tools.
 * @throws {SiYuanError} mapping missing entries, probe failures, and empty catalogs.
 */
export async function testDevtoolsConnection(
  host: Pick<McpClientHost, 'validate' | 'probe'>,
  options: { entry: string; signal?: AbortSignal },
): Promise<TestSuccess> {
  const entry = options.entry.trim()
  if (entry !== '' && !existsSync(entry)) {
    throw new SiYuanError('The configured developer tools entry does not exist.', 'invalidEntry')
  }
  const callerSignal = options.signal
  callerSignal?.throwIfAborted()

  const launch = resolveDevtoolsLaunch({ entry })
  const config = host.validate({
    transport: 'stdio',
    serverName: 'siyuan-devtools-probe',
    command: launch.command,
    args: launch.args,
    env: launch.env,
    toolLoading: 'on-demand',
  }, ['siyuan-devtools-probe'])

  const deadline = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  const signal = callerSignal === undefined ? deadline : AbortSignal.any([deadline, callerSignal])
  const result = await host.probe(config, {
    timeoutMs: PROBE_TIMEOUT_MS,
    maxToolNames: PROBE_MAX_TOOL_NAMES,
    maxPages: PROBE_MAX_PAGES,
    signal,
  })

  if (!result.ok) {
    callerSignal?.throwIfAborted()
    throw new SiYuanError(result.message, 'devtoolsFailed')
  }
  if (result.toolNames.length === 0) {
    throw new SiYuanError('Connected to developer tools MCP, but no tools are exposed.', 'devtoolsNoTools')
  }
  const version = result.serverInfo?.version
  return version === undefined ? { toolCount: result.toolNames.length } : { version, toolCount: result.toolNames.length }
}

/**
 * Choose the command and arguments used to register the developer tools MCP server.
 * @param options - optional overrides for tests.
 * @returns executable, arguments, and environment for the stdio transport.
 */
export function resolveDevtoolsLaunch(options: ResolveDevtoolsOptions = {}): DevtoolsLaunch {
  const env = options.env ?? process.env
  const exists = options.exists ?? existsSync

  const configured = fromEntry(options.entry)
  if (configured !== undefined) return configured

  const fromEnv = fromEntry(env[DEVTOOLS_ENTRY_ENV])
  if (fromEnv !== undefined) return fromEnv

  const installed = options.resolvePackage?.() ?? resolveInstalledEntry(exists)
  const fromPackage = fromEntry(installed)
  if (fromPackage !== undefined) return fromPackage

  // Use the bare `npx` command on every platform: DSH's MCP transport spawns through cross-spawn, which resolves
  // `npx.cmd` / `npx.exe` from PATH on Windows. Hardcoding `npx.cmd` breaks Node distributions that only ship
  // `npx.exe` (such as nvm-windows installs), where the same PATH lookup succeeds for `npx`.
  return {
    command: 'npx',
    args: ['-y', '-p', 'siyuan-devtools@latest', 'siyuan-devtools-mcp'],
    env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
  }
}