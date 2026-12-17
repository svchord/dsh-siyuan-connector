/**
 * Host fetch route backing the settings page's "Test connection" action. The connection layer exposes registered
 * `/api` routes to the authenticated owner only; the route never returns the stored token, only a probe result.
 */
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import type { CredentialProvider } from '@deepseek-ai/dsh-credentials'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials/types'
import type { McpClientHost } from '@deepseek-ai/dsh-mcp-client'
import type { Volatile } from '@deepseek-ai/cordis'
import { normalizeToken, parseEndpoint, SiYuanError, testConnection } from './siyuan.ts'
import { testDevtoolsConnection } from './devtools.ts'
import {
  DEVTOOLS_TEST_ROUTE,
  MAX_TOKEN_LENGTH,
  MAX_URL_LENGTH,
  TEST_ROUTE,
  TOKEN_REF,
  isConnectionErrorCode,
  isDevtoolsErrorCode,
  type TestResponse,
} from './shared.ts'

/** Structural face of the live plugin config needed to compare the saved endpoint. */
interface RouteConfig {
  url: Volatile<string>
}

interface TestDraft {
  url: string
  token: string
  removeToken?: boolean
}

interface DevtoolsTestDraft {
  entry: string
}

function isTestDraft(value: unknown): value is TestDraft {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record.url === 'string' && record.url.length <= MAX_URL_LENGTH
    && typeof record.token === 'string' && record.token.length <= MAX_TOKEN_LENGTH
    && (record.removeToken === undefined || typeof record.removeToken === 'boolean')
}

function isDevtoolsTestDraft(value: unknown): value is DevtoolsTestDraft {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record.entry === 'string' && record.entry.length <= MAX_URL_LENGTH
}

function reply(result: TestResponse): Response {
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Resolve the token a test request should use. A supplied draft token wins; `removeToken` or an empty credential store
 * means an unauthenticated probe; a blank draft reuses the saved token only while the endpoint is unchanged.
 * @returns the token to send, or `''` to connect without Authorization.
 */
async function resolveDraftToken(
  draft: TestDraft,
  endpoint: URL,
  config: RouteConfig,
  credentials: Pick<CredentialProvider, 'resolve'>,
): Promise<string> {
  if (draft.removeToken === true) return ''
  if (draft.token.trim() !== '') return normalizeToken(draft.token)

  const stored = await credentials.resolve(TOKEN_REF as CredentialRef)
  const storedToken = stored?.value.trim() ?? ''
  if (storedToken === '') return ''

  let savedEndpoint: URL | undefined
  try {
    savedEndpoint = parseEndpoint(config.url.get())
  } catch {
    savedEndpoint = undefined
  }
  if (savedEndpoint === undefined || savedEndpoint.href !== endpoint.href) {
    throw new SiYuanError('Enter the token for the new address or remove the saved token.', 'changedURL')
  }
  return normalizeToken(storedToken)
}

/**
 * Register the `POST /api/dsh-siyuan-connector/test` route.
 * @param connection - connection service owning the fetch route.
 * @param credentials - credential service holding the saved token.
 * @param host - shared MCP client host used for probing the draft connection.
 * @param config - live plugin config, read per request for the saved endpoint.
 * @returns the route registration disposer.
 */
export function registerTestRoute(
  connection: Pick<HostConnectionHandle, 'fetch'>,
  credentials: Pick<CredentialProvider, 'resolve'>,
  host: Pick<McpClientHost, 'validate' | 'probe'>,
  config: RouteConfig,
): () => void {
  const dispose = connection.fetch.register({
    path: TEST_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
        return new Response(null, { status: 415 })
      }
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return new Response(null, { status: 400 })
      }
      if (!isTestDraft(body)) return new Response(null, { status: 400 })

      try {
        const endpoint = parseEndpoint(body.url)
        const token = await resolveDraftToken(body, endpoint, config, credentials)
        const value = await testConnection(host, { url: endpoint.href, token, signal: request.signal })
        return reply({ ok: true, value })
      } catch (error) {
        const known = error instanceof SiYuanError && isConnectionErrorCode(error.code)
        const detail = error instanceof SiYuanError ? error.detail : undefined
        return reply({
          ok: false,
          error: known
            ? { code: error.code, message: error.message, ...(detail === undefined ? {} : { detail }) }
            : { code: 'unavailable', message: 'Could not test the SiYuan connection.' },
        })
      }
    },
  })
  return () => { void dispose() }
}

/**
 * Register the `POST /api/dsh-siyuan-connector/test-devtools` route backing the developer tools tab's test action.
 * @param connection - connection service owning the fetch route.
 * @param host - shared MCP client host used for probing the draft stdio server.
 * @returns the route registration disposer.
 */
export function registerDevtoolsTestRoute(
  connection: Pick<HostConnectionHandle, 'fetch'>,
  host: Pick<McpClientHost, 'validate' | 'probe'>,
): () => void {
  const dispose = connection.fetch.register({
    path: DEVTOOLS_TEST_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
        return new Response(null, { status: 415 })
      }
      let body: unknown
      try {
        body = await request.json()
      } catch {
        return new Response(null, { status: 400 })
      }
      if (!isDevtoolsTestDraft(body)) return new Response(null, { status: 400 })

      try {
        const value = await testDevtoolsConnection(host, { entry: body.entry, signal: request.signal })
        return reply({ ok: true, value })
      } catch (error) {
        const known = error instanceof SiYuanError && isDevtoolsErrorCode(error.code)
        const detail = error instanceof SiYuanError ? error.detail : undefined
        return reply({
          ok: false,
          error: known
            ? { code: error.code, message: error.message, ...(detail === undefined ? {} : { detail }) }
            : { code: 'devtoolsFailed', message: 'Could not test the developer tools MCP connection.' },
        })
      }
    },
  })
  return () => { void dispose() }
}