/**
 * SiYuan MCP endpoint validation and live connection probing. The manager owns the real MCP connection; this probe
 * delegates to the shared MCP client host so the settings page exercises the same resolution, transport, and
 * cleanup path as a configured server.
 */
import type { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import { normalizeTokenValue, parseEndpointUrl, type SiYuanErrorCode, type TestSuccess } from './shared.ts'

const PROBE_TIMEOUT_MS = 15_000
const PROBE_MAX_TOOL_NAMES = 4096
const PROBE_MAX_PAGES = 64

/** Failure carrying a settings-page error code. */
export class SiYuanError extends Error {
  /** Error code the settings page maps to localized copy. */
  readonly code: SiYuanErrorCode
  /** Optional diagnostic log shown below the localized error for troubleshooting and copying. */
  readonly detail?: string

  /**
   * @param message - diagnostic text returned to the Host log and route reply.
   * @param code - settings-page error code.
   * @param detail - optional multi-line diagnostic log for the settings page.
   */
  constructor(message: string, code: SiYuanErrorCode = 'unavailable', detail?: string) {
    super(message)
    this.name = 'SiYuanError'
    this.code = code
    this.detail = detail
  }
}

/**
 * Validate a SiYuan MCP endpoint: HTTPS anywhere, or plain HTTP on a loopback host, with no credentials, query, or
 * fragment, and a path ending in `/mcp`.
 * @param value - candidate endpoint text.
 * @returns the parsed endpoint.
 * @throws {SiYuanError} with code `invalidURL` when the address is refused.
 */
export function parseEndpoint(value: string): URL {
  const endpoint = parseEndpointUrl(value)
  if (endpoint === undefined) {
    throw new SiYuanError('Use an HTTPS or local loopback HTTP SiYuan URL ending in /mcp, without credentials, query or fragment.', 'invalidURL')
  }
  return endpoint
}

/**
 * Trim and validate an API token. SiYuan's API token is optional: an empty token means requests go out without an
 * Authorization header, which SiYuan accepts when no API token is set in its Authentication settings.
 * @param raw - token text supplied by the settings page or the credential store.
 * @returns the trimmed token, or `''` for an unauthenticated connection.
 * @throws {SiYuanError} with code `invalidToken`.
 */
export function normalizeToken(raw: string): string {
  const token = normalizeTokenValue(raw)
  if (token === undefined) {
    throw new SiYuanError('Enter a valid SiYuan API token.', 'invalidToken')
  }
  return token
}

function probeFailureCode(message: string, timedOut: boolean): SiYuanErrorCode {
  if (timedOut || /\b(?:timed?\s*out|timeout)\b/i.test(message)) return 'timeout'
  if (/\b(?:401|403)\b|unauthori[sz]ed|forbidden|access denied|authentication (?:failed|required)/i.test(message)) return 'denied'
  return 'unreachable'
}

/**
 * Connect to SiYuan's MCP endpoint through the shared MCP client host and list the tools it exposes.
 * @param host - the official MCP client host service (`ctx.mcpClientHost`).
 * @param options - endpoint URL, optional API token (empty connects without Authorization), and optional caller signal.
 * @returns the server version, when reported, and the number of exposed tools.
 * @throws {SiYuanError} mapping authorization, timeout, reachability, and empty-catalog failures.
 */
export async function testConnection(
  host: Pick<McpClientHost, 'validate' | 'probe'>,
  options: { url: string; token: string; signal?: AbortSignal },
): Promise<TestSuccess> {
  const endpoint = parseEndpoint(options.url)
  const token = normalizeToken(options.token)
  const callerSignal = options.signal
  callerSignal?.throwIfAborted()

  const config = host.validate({
    transport: 'streamable-http',
    serverName: 'siyuan-probe',
    url: endpoint.href,
    headers: token === '' ? {} : { Authorization: `Token ${token}` },
    toolLoading: 'on-demand',
  }, ['siyuan-probe'])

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
    const lines = [
      `endpoint: ${endpoint.href}`,
      `stage: ${result.stage}`,
      `durationMs: ${result.durationMs}`,
      `error: ${result.message}`,
      `closeConfirmed: ${String(result.closeConfirmed)}`,
    ]
    if (result.cleanupError !== undefined) lines.push(`cleanupError: ${result.cleanupError}`)
    throw new SiYuanError(result.message, probeFailureCode(result.message, deadline.aborted), lines.join('\n'))
  }
  if (result.toolNames.length === 0) {
    throw new SiYuanError(
      'Connected to SiYuan, but no MCP tools are exposed. Expose at least one tool in SiYuan\'s MCP settings.',
      'noExposedTools',
      [
        `endpoint: ${endpoint.href}`,
        'stage: list',
        'toolCount: 0',
        `durationMs: ${result.durationMs}`,
        `closeConfirmed: ${String(result.closeConfirmed)}`,
      ].join('\n'),
    )
  }
  const version = result.serverInfo?.version
  return version === undefined ? { toolCount: result.toolNames.length } : { version, toolCount: result.toolNames.length }
}