/**
 * Host fetch route backing the settings page's "Test connection" action. The connection layer exposes registered
 * `/api` routes to the authenticated owner only; the route never returns the stored token, only a probe result.
 */
import { normalizeToken, parseEndpoint, SiYuanError, testConnection } from './siyuan'
import { MAX_TOKEN_LENGTH, MAX_URL_LENGTH, TEST_ROUTE, TOKEN_REF, type TestResponse } from './shared'

/** Structural face of the connection service needed to register one fetch route. */
export interface RouteConnection {
  fetch: {
    register(options: {
      path: string
      methods: readonly string[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }): () => void
  }
}

/** Structural face of the credential service needed to resolve the saved token. */
export interface RouteCredentials {
  resolve(ref: string): Promise<{ value: string } | undefined>
}

/** Structural face of the live plugin config needed to compare the saved endpoint. */
export interface RouteConfig {
  url: { get(): string }
}

interface TestDraft {
  url: string
  token: string
  removeToken?: boolean
}

function isTestDraft(value: unknown): value is TestDraft {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return typeof record.url === 'string' && record.url.length <= MAX_URL_LENGTH
    && typeof record.token === 'string' && record.token.length <= MAX_TOKEN_LENGTH
    && (record.removeToken === undefined || typeof record.removeToken === 'boolean')
}

function reply(result: TestResponse): Response {
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
}

/**
 * Resolve the token a test request should use. A supplied draft token wins; `removeToken` or an empty credential store
 * means an unauthenticated probe; a blank draft reuses the saved token only while the endpoint is unchanged.
 * @returns the token to send, or `''` to connect without Authorization.
 */
async function resolveDraftToken(draft: TestDraft, endpoint: URL, config: RouteConfig, credentials: RouteCredentials): Promise<string> {
  if (draft.removeToken === true) return ''
  if (draft.token.trim() !== '') return normalizeToken(draft.token)

  const stored = await credentials.resolve(TOKEN_REF)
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
 * @param config - live plugin config, read per request for the saved endpoint.
 * @returns the route registration disposer.
 */
export function registerTestRoute(connection: RouteConnection, credentials: RouteCredentials, config: RouteConfig): () => void {
  return connection.fetch.register({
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
        const value = await testConnection({ url: endpoint.href, token, signal: request.signal })
        return reply({ ok: true, value })
      } catch (error) {
        return reply({
          ok: false,
          error: error instanceof SiYuanError
            ? { code: error.code, message: error.message }
            : { code: 'unavailable', message: 'Could not test the SiYuan connection.' },
        })
      }
    },
  })
}