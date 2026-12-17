/**
 * SiYuan MCP endpoint validation and live connection probing. The manager owns the real MCP connection; this probe
 * only answers the settings page's "Test connection" action with what SiYuan currently exposes.
 */
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import manifest from '../package.json' with { type: 'json' }
import { normalizeTokenValue, parseEndpointUrl, type SiYuanErrorCode, type TestSuccess } from './shared'

const PROBE_TIMEOUT_MS = 15_000
const SESSION_CLOSE_TIMEOUT_MS = 2_000

/** Failure carrying a settings-page error code. */
export class SiYuanError extends Error {
  /** Error code the settings page maps to localized copy. */
  readonly code: SiYuanErrorCode

  /**
   * @param message - diagnostic text returned to the Host log and route reply.
   * @param code - settings-page error code.
   */
  constructor(message: string, code: SiYuanErrorCode = 'unavailable') {
    super(message)
    this.name = 'SiYuanError'
    this.code = code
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

/**
 * Connect to SiYuan's MCP endpoint and list the tools it exposes.
 * @param options - endpoint URL, optional API token (empty connects without Authorization), and optional caller signal.
 * @returns the server version, when reported, and the number of exposed tools.
 * @throws {SiYuanError} mapping authorization, timeout, reachability, and empty-catalog failures.
 */
export async function testConnection(options: { url: string; token: string; signal?: AbortSignal }): Promise<TestSuccess> {
  const endpoint = parseEndpoint(options.url)
  const token = normalizeToken(options.token)
  const callerSignal = options.signal
  callerSignal?.throwIfAborted()

  const deadline = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  const signal = callerSignal === undefined ? deadline : AbortSignal.any([deadline, callerSignal])
  let denied = false

  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: token === '' ? {} : { headers: { Authorization: `Token ${token}` } },
    redirectPolicy: 'follow',
    async fetch(input, init) {
      const limit = init?.method === 'DELETE' ? AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS) : signal
      const requestSignal = init?.signal == null ? limit : AbortSignal.any([limit, init.signal])
      const response = await fetch(input, { ...init, signal: requestSignal, redirect: 'error' })
      denied ||= response.status === 401 || response.status === 403
      return response
    },
  })
  const client = new Client(
    { name: manifest.name, version: manifest.version },
    { versionNegotiation: { mode: 'auto' } },
  )

  try {
    await client.connect(transport, { signal })
    const tools = new Set<string>()
    const seenCursors = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await client.listTools(cursor === undefined ? undefined : { cursor }, { signal })
      for (const tool of page.tools) tools.add(tool.name)
      cursor = page.nextCursor
      if (cursor !== undefined) {
        if (seenCursors.has(cursor)) throw new SiYuanError('SiYuan repeated an MCP tools page.')
        seenCursors.add(cursor)
      }
    } while (cursor !== undefined)

    if (tools.size === 0) {
      throw new SiYuanError('Connected to SiYuan, but no MCP tools are exposed. Expose at least one tool in SiYuan\'s MCP settings.', 'noExposedTools')
    }
    const version = client.getServerVersion()?.version
    return version === undefined ? { toolCount: tools.size } : { version, toolCount: tools.size }
  } catch (error) {
    callerSignal?.throwIfAborted()
    if (error instanceof SiYuanError) throw error
    if (denied) throw new SiYuanError('SiYuan denied access. Check the API token and workspace access.', 'denied')
    if (deadline.aborted) throw new SiYuanError('The SiYuan connection timed out.', 'timeout')
    throw new SiYuanError('Could not reach SiYuan. Check that it is running and verify the MCP URL.', 'unreachable')
  } finally {
    try {
      if (transport.sessionId !== undefined) await transport.terminateSession()
    } catch {
      // Older SiYuan builds may not support explicit MCP session termination.
    } finally {
      await client.close()
    }
  }
}