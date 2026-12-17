/**
 * Resolve how to launch the SiYuan developer tools stdio MCP server. The plugin prefers an explicit entry path,
 * then `SIYUAN_DEVTOOLS_MCP_ENTRY`, then an installed `siyuan-devtools` package, and finally falls back to npx.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import type { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { DEVTOOLS_ENTRY_ENV, type TestSuccess } from './shared.ts'
import { SiYuanError } from './siyuan.ts'

/** How the developer tools launch was resolved. */
export type DevtoolsLaunchSource = 'entry' | 'env' | 'package' | 'npx'

/** Launch parameters for the developer tools MCP child process. */
export interface DevtoolsLaunch {
  /** Executable used to start the server. */
  command: string
  /** Arguments passed to the executable. */
  args: string[]
  /** Child environment; selects the desktop client target explicitly. */
  env: Record<string, string>
  /** Where the executable/entry came from, used in diagnostics. */
  source: DevtoolsLaunchSource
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

interface PackageManifest {
  bin?: string | Record<string, string>
}

const DIAGNOSTIC_MAX_LENGTH = 8000

function fromEntry(entry: string | undefined, source: DevtoolsLaunchSource): DevtoolsLaunch | undefined {
  const trimmed = entry?.trim() ?? ''
  if (trimmed === '') return undefined
  return {
    command: process.execPath,
    args: [trimmed],
    env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
    source,
  }
}

function resolveInstalledEntry(exists: (path: string) => boolean): string | undefined {
  try {
    const require = createRequire(import.meta.url)
    const packageJsonPath = require.resolve('siyuan-devtools/package.json')
    const manifest = require('siyuan-devtools/package.json') as PackageManifest
    const binField = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.['siyuan-devtools-mcp']
    if (binField === undefined || binField.trim() === '') return undefined
    const entry = resolve(dirname(packageJsonPath), binField)
    return exists(entry) ? entry : undefined
  } catch {
    return undefined
  }
}

const PROBE_TIMEOUT_MS = 15_000
const PROBE_MAX_TOOL_NAMES = 4096
const PROBE_MAX_PAGES = 64

function quoteArg(value: string): string {
  return /[\s"'\\]/.test(value) ? JSON.stringify(value) : value
}

function formatLaunch(launch: DevtoolsLaunch): string[] {
  return [
    `launch.source: ${launch.source}`,
    `launch.command: ${[launch.command, ...launch.args].map(quoteArg).join(' ')}`,
    `launch.env: ${Object.entries(launch.env).map(([key, value]) => `${key}=${value}`).join(', ')}`,
  ]
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const lines = [error.stack ?? `${error.name}: ${error.message}`]
  const cause = (error as Error & { cause?: unknown }).cause
  if (cause !== undefined) {
    lines.push(`Caused by: ${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}`)
  }
  return lines.join('\n')
}

function clipDiagnostic(text: string): string {
  return text.length > DIAGNOSTIC_MAX_LENGTH ? `${text.slice(0, DIAGNOSTIC_MAX_LENGTH)}\n... (truncated)` : text
}

/**
 * Probe the configured developer tools stdio MCP server through the shared MCP client host. The probe only
 * performs the MCP handshake and tool discovery; it does not launch or attach to the SiYuan desktop client.
 * @param host - official MCP client host service (`ctx.mcpClientHost`).
 * @param options - draft entry path and optional caller signal.
 * @returns server version, when reported, and the number of exposed tools.
 * @throws {SiYuanError} mapping missing entries, probe failures, and empty catalogs, with a copyable diagnostic log.
 */
export async function testDevtoolsConnection(
  host: Pick<McpClientHost, 'validate' | 'probe'>,
  options: { entry: string; signal?: AbortSignal },
): Promise<TestSuccess> {
  const entry = options.entry.trim()
  if (entry !== '' && !existsSync(entry)) {
    throw new SiYuanError(
      'The configured developer tools entry does not exist.',
      'invalidEntry',
      clipDiagnostic(`entry: ${entry}\nentryExists: false`),
    )
  }
  const callerSignal = options.signal
  callerSignal?.throwIfAborted()

  const launch = resolveDevtoolsLaunch({ entry })
  const launchLines = formatLaunch(launch)
  const configInput = {
    transport: 'stdio' as const,
    serverName: 'siyuan-devtools-probe',
    command: launch.command,
    args: launch.args,
    env: launch.env,
    toolLoading: 'on-demand' as const,
  }

  let config: ReturnType<McpClientHost['validate']>
  try {
    config = host.validate(configInput, ['siyuan-devtools-probe'])
  } catch (error) {
    callerSignal?.throwIfAborted()
    throw new SiYuanError(
      'Developer tools MCP configuration was rejected.',
      'devtoolsFailed',
      clipDiagnostic([...launchLines, 'stage: validate', `error: ${describeError(error)}`].join('\n')),
    )
  }

  const deadline = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  const signal = callerSignal === undefined ? deadline : AbortSignal.any([deadline, callerSignal])
  let result: Awaited<ReturnType<McpClientHost['probe']>>
  try {
    result = await host.probe(config, {
      timeoutMs: PROBE_TIMEOUT_MS,
      maxToolNames: PROBE_MAX_TOOL_NAMES,
      maxPages: PROBE_MAX_PAGES,
      signal,
    })
  } catch (error) {
    callerSignal?.throwIfAborted()
    throw new SiYuanError(
      'Developer tools MCP probe failed.',
      'devtoolsFailed',
      clipDiagnostic([...launchLines, 'stage: probe', `error: ${describeError(error)}`].join('\n')),
    )
  }

  if (!result.ok) {
    callerSignal?.throwIfAborted()
    const lines = [
      ...launchLines,
      `stage: ${result.stage}`,
      `durationMs: ${result.durationMs}`,
      `error: ${result.message}`,
      `closeConfirmed: ${String(result.closeConfirmed)}`,
    ]
    if (result.cleanupError !== undefined) lines.push(`cleanupError: ${result.cleanupError}`)
    throw new SiYuanError(result.message, 'devtoolsFailed', clipDiagnostic(lines.join('\n')))
  }
  if (result.toolNames.length === 0) {
    throw new SiYuanError(
      'Connected to developer tools MCP, but no tools are exposed.',
      'devtoolsNoTools',
      clipDiagnostic([
        ...launchLines,
        'stage: list',
        'toolCount: 0',
        `durationMs: ${result.durationMs}`,
        `closeConfirmed: ${String(result.closeConfirmed)}`,
      ].join('\n')),
    )
  }
  const version = result.serverInfo?.version
  return version === undefined ? { toolCount: result.toolNames.length } : { version, toolCount: result.toolNames.length }
}

/**
 * Choose the command and arguments used to register the developer tools MCP server.
 * @param options - optional overrides for tests.
 * @returns executable, arguments, environment, and resolution source for the stdio transport.
 */
export function resolveDevtoolsLaunch(options: ResolveDevtoolsOptions = {}): DevtoolsLaunch {
  const env = options.env ?? process.env
  const exists = options.exists ?? existsSync

  const configured = fromEntry(options.entry, 'entry')
  if (configured !== undefined) return configured

  const fromEnv = fromEntry(env[DEVTOOLS_ENTRY_ENV], 'env')
  if (fromEnv !== undefined) return fromEnv

  const installed = options.resolvePackage !== undefined ? options.resolvePackage() : resolveInstalledEntry(exists)
  const fromPackage = fromEntry(installed, 'package')
  if (fromPackage !== undefined) return fromPackage

  // Use the bare `npx` command on every platform: DSH's MCP transport spawns through cross-spawn, which resolves
  // `npx.cmd` / `npx.exe` from PATH on Windows. Hardcoding `npx.cmd` breaks Node distributions that only ship
  // `npx.exe` (such as nvm-windows installs), where the same PATH lookup succeeds for `npx`.
  return {
    command: 'npx',
    args: ['-y', '-p', 'siyuan-devtools@latest', 'siyuan-devtools-mcp'],
    env: { SIYUAN_DEVTOOLS_TARGET: 'electron' },
    source: 'npx',
  }
}