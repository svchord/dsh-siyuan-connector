/**
 * Constants shared by the Host plugin, its HTTP test route, and the browser settings page.
 * The client bundle inlines this module at build time, so no runtime cross-half import exists.
 */

/** Default SiYuan MCP endpoint (SiYuan's built-in streamable HTTP MCP server). */
export const DEFAULT_URL = 'http://127.0.0.1:6806/mcp'

/** MCP server name registered with the shared MCP manager; also the settings namespace. */
export const SERVER_NAME = 'siyuan'

/** Credential reference holding the optional SiYuan API token; the manager expands it in the Authorization header. */
export const TOKEN_REF = 'SIYUAN_API_TOKEN'

/** Host fetch route used by the settings page's "Test connection" action. */
export const TEST_ROUTE = '/api/dsh-siyuan-connector/test'

/** Supported MCP tool loading modes, matching the shared MCP manager. */
export const TOOL_LOADING_MODES = ['eager', 'on-demand'] as const

/** Whether SiYuan tools load eagerly or on demand. */
export type ToolLoading = (typeof TOOL_LOADING_MODES)[number]

/** Error codes the settings page knows how to explain. */
export type SiYuanErrorCode =
  | 'invalidURL'
  | 'invalidToken'
  | 'changedURL'
  | 'denied'
  | 'timeout'
  | 'unreachable'
  | 'noExposedTools'
  | 'unavailable'

/** Result of a successful connection test. */
export interface TestSuccess {
  /** Version reported by the SiYuan MCP server, when it reports one. */
  version?: string
  /** Number of MCP tools SiYuan currently exposes. */
  toolCount: number
}

/** Reply body of {@link TEST_ROUTE}. */
export type TestResponse =
  | { ok: true; value: TestSuccess }
  | { ok: false; error: { code: SiYuanErrorCode; message: string } }