/**
 * Constants shared by the Host plugin, its HTTP test route, and the browser settings page.
 * The client bundle inlines this module at build time, so no runtime cross-half import exists.
 */

/** Default SiYuan MCP endpoint (SiYuan's built-in streamable HTTP MCP server). */
export const DEFAULT_URL = 'http://127.0.0.1:6806/mcp'

/** MCP server name registered with the shared MCP manager; also the settings namespace. */
export const SERVER_NAME = 'siyuan'

/** MCP server name used by the SiYuan developer tools stdio server. */
export const DEVTOOLS_SERVER_NAME = 'siyuan-devtools'

/** Optional environment override pointing at the built siyuan-devtools MCP entry. */
export const DEVTOOLS_ENTRY_ENV = 'SIYUAN_DEVTOOLS_MCP_ENTRY'

/** Credential reference holding the optional SiYuan API token; the manager expands it in the Authorization header. */
export const TOKEN_REF = 'SIYUAN_API_TOKEN'

/** Host fetch route used by the settings page's "Test connection" action. */
export const TEST_ROUTE = '/api/dsh-siyuan-connector/test'

/** Host fetch route used by the developer tools tab's "Test connection" action. */
export const DEVTOOLS_TEST_ROUTE = '/api/dsh-siyuan-connector/test-devtools'

/** Longest accepted MCP URL, enforced by both the Host route and the settings form. */
export const MAX_URL_LENGTH = 2048

/** Longest accepted API token, enforced by both the Host route and the settings form. */
export const MAX_TOKEN_LENGTH = 4096

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
// A token rides an HTTP header verbatim: printable ASCII without spaces is exactly what fetch accepts.
const LEGAL_TOKEN = /^[!-~]+$/

/**
 * Validate a SiYuan MCP endpoint: HTTPS anywhere, or plain HTTP on a loopback host, with no credentials, query, or
 * fragment, and a path ending in `/mcp`.
 * @param value - candidate endpoint text.
 * @returns the parsed endpoint, or undefined when refused.
 */
export function parseEndpointUrl(value: string): URL | undefined {
  const trimmed = value.trim()
  if (trimmed === '' || trimmed.length > MAX_URL_LENGTH) return undefined
  let endpoint: URL
  try {
    endpoint = new URL(trimmed)
  } catch {
    return undefined
  }
  const allowedProtocol = endpoint.protocol === 'https:'
    || (endpoint.protocol === 'http:' && LOOPBACK_HOSTS.has(endpoint.hostname))
  if (!allowedProtocol || endpoint.username !== '' || endpoint.password !== '' || endpoint.search !== ''
    || endpoint.hash !== '' || !endpoint.pathname.endsWith('/mcp')) {
    return undefined
  }
  return endpoint
}

/**
 * Trim and validate an optional API token.
 * @param raw - token text supplied by the settings page or the credential store.
 * @returns the trimmed token (`''` means unauthenticated), or undefined when invalid.
 */
export function normalizeTokenValue(raw: string): string | undefined {
  const token = raw.trim()
  if (token.length > MAX_TOKEN_LENGTH || (token !== '' && !LEGAL_TOKEN.test(token))) return undefined
  return token
}

/** Supported MCP tool loading modes, matching the shared MCP manager. */
export const TOOL_LOADING_MODES = ['eager', 'on-demand'] as const

/** Whether SiYuan tools load eagerly or on demand. */
export type ToolLoading = (typeof TOOL_LOADING_MODES)[number]

/** Error codes returned by the SiYuan connection test route. */
export const CONNECTION_ERROR_CODES = [
  'invalidURL',
  'invalidToken',
  'changedURL',
  'denied',
  'timeout',
  'unreachable',
  'noExposedTools',
  'unavailable',
] as const

/** Error code returned by the SiYuan connection test route. */
export type ConnectionErrorCode = (typeof CONNECTION_ERROR_CODES)[number]

/** Error codes returned by the developer tools test route and its browser-side transport. */
export const DEVTOOLS_ERROR_CODES = [
  'invalidEntry',
  'devtoolsFailed',
  'devtoolsNoTools',
  'devtoolsUnreachable',
  'devtoolsUnavailable',
] as const

/** Error code returned by the developer tools test route and its browser-side transport. */
export type DevtoolsErrorCode = (typeof DEVTOOLS_ERROR_CODES)[number]

/** Every settings error code understood by the client. */
export const SIYUAN_ERROR_CODES = [
  ...CONNECTION_ERROR_CODES,
  ...DEVTOOLS_ERROR_CODES,
] as const

/** Combined error code union used by the shared error wrapper. */
export type SiYuanErrorCode = (typeof SIYUAN_ERROR_CODES)[number]

function isCodeIn<T extends string>(codes: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (codes as readonly string[]).includes(value)
}

/**
 * Runtime guard for connection test error codes crossing the Host/client boundary.
 * @param value - untrusted reply field.
 * @returns whether the value is a SiYuan connection error code.
 */
export function isConnectionErrorCode(value: unknown): value is ConnectionErrorCode {
  return isCodeIn(CONNECTION_ERROR_CODES, value)
}

/**
 * Runtime guard for developer tools test error codes crossing the Host/client boundary.
 * @param value - untrusted reply field.
 * @returns whether the value is a developer tools error code.
 */
export function isDevtoolsErrorCode(value: unknown): value is DevtoolsErrorCode {
  return isCodeIn(DEVTOOLS_ERROR_CODES, value)
}

/**
 * Runtime guard for any known settings error code.
 * @param value - untrusted reply field.
 * @returns whether the value is one of the known error codes.
 */
export function isSiYuanErrorCode(value: unknown): value is SiYuanErrorCode {
  return isCodeIn(SIYUAN_ERROR_CODES, value)
}

/** Result of a successful connection test. */
export interface TestSuccess {
  /** Version reported by the MCP server, when it reports one. */
  version?: string
  /** Number of MCP tools the server currently exposes. */
  toolCount: number
}

/** Reply body of a settings route, parameterized by which error-code family that route may return. */
export type TestResponse<TCode extends SiYuanErrorCode = SiYuanErrorCode> =
  | { ok: true; value: TestSuccess }
  | { ok: false; error: { code: TCode; message: string; detail?: string } }