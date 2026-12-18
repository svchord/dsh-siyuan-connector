/**
 * Settings page controller: owns the staged drafts for the two independent settings tabs (SiYuan connection and
 * developer tools MCP), saves each tab to its own slice of the volatile config namespace plus the credential store
 * for the connection tab, and drives the matching Host test route. React reads snapshots through
 * `useSyncExternalStore`.
 */
import {
  DEFAULT_URL,
  DEVTOOLS_TEST_ROUTE,
  SERVER_NAME,
  TEST_ROUTE,
  TOKEN_REF,
  isConnectionErrorCode,
  isDevtoolsErrorCode,
  normalizeTokenValue,
  parseEndpointUrl,
  type ConnectionErrorCode,
  type DevtoolsErrorCode,
  type SiYuanErrorCode,
  type TestResponse,
  type ToolLoading,
} from '../shared.ts'
import type { ConfigSnapshot, SettingsClientContext, SettingsPathOp } from './context.ts'
import type { MessageKey } from './locales.ts'

/** Settings namespace exposed by the Host plugin (the profile entry id). */
export const SETTINGS_NAMESPACE = SERVER_NAME

/** Committed settings values resolved from the settings namespace. */
export interface SettingsValues {
  enabled: boolean
  url: string
  toolLoading: ToolLoading
  devtoolsEnabled: boolean
  devtoolsToolLoading: ToolLoading
  devtoolsEntry: string
}

/** Inline feedback rendered inside one tab panel. */
export interface Feedback {
  tone: 'success' | 'error'
  key: MessageKey
  params?: Record<string, string | number>
  /** Multi-line diagnostic log for failed tests; shown with a copy button on the settings page. */
  detail?: string
}

/** What one connection test request sends to the Host route. */
export interface TestDraft {
  url: string
  token: string
  removeToken: boolean
}

/** What one developer tools test request sends to the Host route. */
export interface DevtoolsTestDraft {
  entry: string
}

/** Independent state of the SiYuan connection tab. */
export interface ConnectionState {
  draftEnabled: boolean
  draftUrl: string
  draftToolLoading: ToolLoading
  tokenInput: string
  removeToken: boolean
  tokenConfigured: boolean
  tokenWritable: boolean
  busy: 'saving' | 'testing' | null
  feedback: Feedback | null
}

/** Independent state of the developer tools tab. */
export interface DevtoolsState {
  draftEnabled: boolean
  draftToolLoading: ToolLoading
  draftEntry: string
  busy: 'saving' | 'testing' | null
  feedback: Feedback | null
}

/** Immutable snapshot rendered by the settings card. */
export interface SettingsState {
  phase: 'loading' | 'ready' | 'unavailable'
  writable: boolean
  saved: SettingsValues
  connection: ConnectionState
  devtools: DevtoolsState
}

/**
 * Validate a draft endpoint the same way the Host does before sending it.
 * @param value - candidate URL text.
 * @returns the normalized href, or undefined when refused.
 */
export function normalizeUrl(value: string): string | undefined {
  return parseEndpointUrl(value)?.href
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function credentialAccepted(result: unknown): boolean {
  if (result === false) return false
  return !(isRecord(result) && result.ok === false)
}

function decodeSettings(snapshot: ConfigSnapshot): SettingsValues {
  const value = isRecord(snapshot.value) ? snapshot.value : {}
  const enabled = value.enabled !== false
  const url = typeof value.url === 'string' && value.url.trim() !== '' ? value.url : DEFAULT_URL
  const toolLoading: ToolLoading = value.toolLoading === 'eager' ? 'eager' : 'on-demand'
  const devtoolsEnabled = value.devtoolsEnabled !== false
  const devtoolsToolLoading: ToolLoading = value.devtoolsToolLoading === 'eager' ? 'eager' : 'on-demand'
  const devtoolsEntry = typeof value.devtoolsEntry === 'string' ? value.devtoolsEntry : ''
  return { enabled, url, toolLoading, devtoolsEnabled, devtoolsToolLoading, devtoolsEntry }
}

/**
 * Whether the connection tab holds changes not yet committed to the Host.
 * @param state - current controller snapshot.
 * @returns true when saving the connection tab would write something.
 */
export function isConnectionDirty(state: SettingsState): boolean {
  const { connection, saved } = state
  if (connection.draftEnabled !== saved.enabled) return true
  const url = normalizeUrl(connection.draftUrl) ?? connection.draftUrl.trim()
  const savedUrl = normalizeUrl(saved.url) ?? saved.url
  if (url !== savedUrl || connection.draftToolLoading !== saved.toolLoading) return true
  if (connection.removeToken) return connection.tokenConfigured
  return connection.tokenInput.trim() !== ''
}

/**
 * Whether the developer tools tab holds changes not yet committed to the Host.
 * @param state - current controller snapshot.
 * @returns true when saving the developer tools tab would write something.
 */
export function isDevtoolsDirty(state: SettingsState): boolean {
  const { devtools, saved } = state
  return devtools.draftEnabled !== saved.devtoolsEnabled
    || devtools.draftToolLoading !== saved.devtoolsToolLoading
    || devtools.draftEntry.trim() !== saved.devtoolsEntry.trim()
}

interface RouteCodec<TCode extends SiYuanErrorCode> {
  isCode(value: unknown): value is TCode
  unreachable: TCode
  unavailable: TCode
}

async function postJsonRoute<TDraft extends object, TCode extends SiYuanErrorCode>(
  path: string,
  draft: TDraft,
  signal: AbortSignal,
  codec: RouteCodec<TCode>,
): Promise<TestResponse<TCode>> {
  let response: Response
  try {
    response = await fetch(`.${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    return { ok: false, error: { code: codec.unreachable, message: 'Could not reach the Host plugin route.' } }
  }
  if (!response.ok) {
    return { ok: false, error: { code: codec.unavailable, message: `Host route answered ${String(response.status)}.` } }
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (!isRecord(body) || typeof body.ok !== 'boolean') {
    return { ok: false, error: { code: codec.unavailable, message: 'Invalid reply from the Host plugin route.' } }
  }
  if (body.ok) {
    const value = isRecord(body.value) ? body.value : {}
    const toolCount = typeof value.toolCount === 'number' ? value.toolCount : 0
    const version = typeof value.version === 'string' ? value.version : undefined
    return { ok: true, value: version === undefined ? { toolCount } : { version, toolCount } }
  }
  const error = isRecord(body.error) ? body.error : {}
  const code: TCode = codec.isCode(error.code) ? error.code : codec.unavailable
  const message = typeof error.message === 'string' ? error.message : 'Connection test failed.'
  const detail = typeof error.detail === 'string' && error.detail.trim() !== '' ? error.detail : undefined
  return {
    ok: false,
    error: detail === undefined ? { code, message } : { code, message, detail },
  }
}

/**
 * Ask the Host plugin to probe SiYuan with this draft.
 * @param draft - endpoint, optional replacement token (blank keeps the saved token), and pending removal flag.
 * @param signal - abort signal owned by the controller.
 * @returns the Host reply, using only SiYuan connection error codes.
 */
export function callTestRoute(draft: TestDraft, signal: AbortSignal): Promise<TestResponse<ConnectionErrorCode>> {
  return postJsonRoute(TEST_ROUTE, draft, signal, {
    isCode: isConnectionErrorCode,
    unreachable: 'unreachable',
    unavailable: 'unavailable',
  })
}

/**
 * Ask the Host plugin to probe the developer tools stdio MCP server with this draft entry.
 * @param draft - optional entry path override.
 * @param signal - abort signal owned by the controller.
 * @returns the Host reply, using only developer tools error codes.
 */
export function callDevtoolsTestRoute(
  draft: DevtoolsTestDraft,
  signal: AbortSignal,
): Promise<TestResponse<DevtoolsErrorCode>> {
  return postJsonRoute(DEVTOOLS_TEST_ROUTE, draft, signal, {
    isCode: isDevtoolsErrorCode,
    unreachable: 'devtoolsUnreachable',
    unavailable: 'devtoolsUnavailable',
  })
}

/** Reactive settings controller for the two-tab settings card. */
export class SettingsController {
  private readonly scope: SettingsClientContext['configForms']
  private readonly remote: SettingsClientContext['remote']
  private readonly listeners = new Set<() => void>()
  private readonly disposers: Array<() => void> = []
  private readonly scopeForm: ReturnType<SettingsClientContext['configForms']['get']>
  private state: SettingsState = {
    phase: 'loading',
    writable: false,
    saved: {
      enabled: true,
      url: DEFAULT_URL,
      toolLoading: 'on-demand',
      devtoolsEnabled: true,
      devtoolsToolLoading: 'on-demand',
      devtoolsEntry: '',
    },
    connection: {
      draftEnabled: true,
      draftUrl: DEFAULT_URL,
      draftToolLoading: 'on-demand',
      tokenInput: '',
      removeToken: false,
      tokenConfigured: false,
      tokenWritable: false,
      busy: null,
      feedback: null,
    },
    devtools: {
      draftEnabled: true,
      draftToolLoading: 'on-demand',
      draftEntry: '',
      busy: null,
      feedback: null,
    },
  }
  private disposed = false
  private credentialRead = 0
  private connectionAbort: AbortController | null = null
  private devtoolsAbort: AbortController | null = null

  /**
   * @param ctx - browser plugin context carrying the settings and credential services.
   */
  constructor(ctx: SettingsClientContext) {
    this.scope = ctx.configForms
    this.remote = ctx.remote
    this.scopeForm = this.scope.get(SETTINGS_NAMESPACE)
    this.disposers.push(this.scopeForm.subscribe(() => { this.syncFromScope() }))
    this.disposers.push(this.remote.$on('credentials/reference-updated', (ref) => {
      if (String(ref) === TOKEN_REF) void this.refreshCredential()
    }))
    this.syncFromScope()
    void this.refreshCredential()
  }

  /** @returns the current immutable snapshot. */
  getSnapshot = (): SettingsState => this.state

  /**
   * Observe snapshot replacements.
   * @param listener - invoked after each snapshot change.
   * @returns the disposer removing the listener.
   */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Re-read settings and credentials after a failed read. */
  retry = (): void => {
    this.syncFromScope()
    void this.refreshCredential()
  }

  /** Stage whether the built-in SiYuan MCP server is registered. */
  setEnabled = (draftEnabled: boolean): void => {
    this.patchConnection({ draftEnabled, feedback: null })
  }

  /** Stage a new MCP URL. */
  setUrl = (draftUrl: string): void => {
    this.patchConnection({ draftUrl, feedback: null })
  }

  /** Stage a new tool loading mode. */
  setToolLoading = (draftToolLoading: ToolLoading): void => {
    this.patchConnection({ draftToolLoading, feedback: null })
  }

  /** Stage a replacement API token; typing clears a pending removal. */
  setToken = (tokenInput: string): void => {
    this.patchConnection({ tokenInput, removeToken: false, feedback: null })
  }

  /** Stage or cancel removal of the saved token; removal wins over any typed token. */
  setRemoveToken = (removeToken: boolean): void => {
    this.patchConnection({
      removeToken,
      tokenInput: removeToken ? '' : this.state.connection.tokenInput,
      feedback: null,
    })
  }

  /** Stage whether the developer tools MCP server is registered. */
  setDevtoolsEnabled = (draftEnabled: boolean): void => {
    this.patchDevtools({ draftEnabled, feedback: null })
  }

  /** Stage the developer tools tool loading mode. */
  setDevtoolsToolLoading = (draftToolLoading: ToolLoading): void => {
    this.patchDevtools({ draftToolLoading, feedback: null })
  }

  /** Stage an optional absolute path to the developer tools MCP entry. */
  setDevtoolsEntry = (draftEntry: string): void => {
    this.patchDevtools({ draftEntry, feedback: null })
  }

  /** Drop staged connection edits and connection feedback. */
  discardConnection = (): void => {
    this.patchConnection({
      draftEnabled: this.state.saved.enabled,
      draftUrl: this.state.saved.url,
      draftToolLoading: this.state.saved.toolLoading,
      tokenInput: '',
      removeToken: false,
      feedback: null,
    })
  }

  /** Drop staged developer tools edits and developer tools feedback. */
  discardDevtools = (): void => {
    this.patchDevtools({
      draftEnabled: this.state.saved.devtoolsEnabled,
      draftToolLoading: this.state.saved.devtoolsToolLoading,
      draftEntry: this.state.saved.devtoolsEntry,
      feedback: null,
    })
  }

  /** Probe the staged SiYuan connection through the connection test route. */
  testConnection = async (): Promise<void> => {
    if (this.state.connection.busy !== null || this.disposed) return
    const validated = this.validateConnectionDrafts()
    if ('error' in validated) {
      this.patchConnection({ feedback: validated.error })
      return
    }
    this.patchConnection({ busy: 'testing', feedback: null })
    const controller = new AbortController()
    this.connectionAbort = controller
    try {
      const reply = await callTestRoute({
        url: validated.url,
        token: validated.token,
        removeToken: this.state.connection.removeToken,
      }, controller.signal)
      if (this.disposed || controller.signal.aborted) return
      if (reply.ok) {
        this.patchConnection({
          feedback: { tone: 'success', key: 'connected', params: { count: reply.value.toolCount } },
        })
      } else {
        this.patchConnection({
          feedback: {
            tone: 'error',
            key: reply.error.code,
            ...(reply.error.detail === undefined ? {} : { detail: reply.error.detail }),
          },
        })
      }
    } catch {
      if (!controller.signal.aborted && !this.disposed) {
        this.patchConnection({ feedback: { tone: 'error', key: 'unreachable' } })
      }
    } finally {
      if (this.connectionAbort === controller) this.connectionAbort = null
      if (!this.disposed) this.patchConnection({ busy: null })
    }
  }

  /** Probe the staged developer tools stdio MCP server through its own test route. */
  testDevtools = async (): Promise<void> => {
    if (this.state.devtools.busy !== null || this.disposed) return
    this.patchDevtools({ busy: 'testing', feedback: null })
    const controller = new AbortController()
    this.devtoolsAbort = controller
    try {
      const reply = await callDevtoolsTestRoute({
        entry: this.state.devtools.draftEntry.trim(),
      }, controller.signal)
      if (this.disposed || controller.signal.aborted) return
      if (reply.ok) {
        this.patchDevtools({
          feedback: { tone: 'success', key: 'devtoolsConnected', params: { count: reply.value.toolCount } },
        })
      } else {
        this.patchDevtools({
          feedback: {
            tone: 'error',
            key: reply.error.code,
            ...(reply.error.detail === undefined ? {} : { detail: reply.error.detail }),
          },
        })
      }
    } catch {
      if (!controller.signal.aborted && !this.disposed) {
        this.patchDevtools({ feedback: { tone: 'error', key: 'devtoolsUnreachable' } })
      }
    } finally {
      if (this.devtoolsAbort === controller) this.devtoolsAbort = null
      if (!this.disposed) this.patchDevtools({ busy: null })
    }
  }

  /** Persist staged connection settings and token without touching developer tools settings. */
  saveConnection = async (): Promise<void> => {
    if (this.state.connection.busy !== null || this.disposed) return
    if (!this.state.writable) {
      this.patchConnection({ feedback: { tone: 'error', key: 'readOnly' } })
      return
    }
    const validated = this.validateConnectionDrafts()
    if ('error' in validated) {
      this.patchConnection({ feedback: validated.error })
      return
    }
    const { url, token } = validated
    const enabled = this.state.connection.draftEnabled
    const toolLoading = this.state.connection.draftToolLoading
    const removeToken = this.state.connection.removeToken
    const previous: SettingsValues = { ...this.state.saved }
    const ops: SettingsPathOp[] = []
    const rollbackOps: SettingsPathOp[] = []
    const savedUrl = normalizeUrl(previous.url) ?? previous.url
    if (enabled !== previous.enabled) {
      ops.push({ op: 'set', path: ['enabled'], value: enabled })
      rollbackOps.push({ op: 'set', path: ['enabled'], value: previous.enabled })
    }
    if (url !== savedUrl) {
      ops.push({ op: 'set', path: ['url'], value: url })
      rollbackOps.push({ op: 'set', path: ['url'], value: previous.url })
    }
    if (toolLoading !== previous.toolLoading) {
      ops.push({ op: 'set', path: ['toolLoading'], value: toolLoading })
      rollbackOps.push({ op: 'set', path: ['toolLoading'], value: previous.toolLoading })
    }

    this.patchConnection({ busy: 'saving', feedback: null })
    let configApplied = false
    try {
      if (ops.length > 0) {
        const accepted = await this.scopeForm.mutate(ops)
        if (!accepted) {
          if (!this.disposed) this.patchConnection({ feedback: { tone: 'error', key: 'saveFailed' } })
          return
        }
        configApplied = true
      }

      const tokenStored = await this.writeToken(token, removeToken)
      if (!tokenStored) {
        if (configApplied) await this.rollbackConfig(rollbackOps)
        if (!this.disposed) {
          this.syncFromScope()
          this.patchConnection({ feedback: { tone: 'error', key: 'saveFailed' } })
          await this.refreshCredential()
        }
        return
      }

      if (!this.disposed) {
        this.setState({
          saved: { ...this.state.saved, enabled, url, toolLoading },
          connection: {
            ...this.state.connection,
            draftEnabled: enabled,
            draftUrl: url,
            draftToolLoading: toolLoading,
            tokenInput: '',
            removeToken: false,
            feedback: { tone: 'success', key: 'saved' },
          },
        })
        await this.refreshCredential()
      }
    } catch {
      // Compensate the config write so a failed credential write never leaves half-applied settings.
      if (configApplied) await this.rollbackConfig(rollbackOps)
      if (!this.disposed) {
        this.syncFromScope()
        this.patchConnection({ feedback: { tone: 'error', key: 'saveFailed' } })
        await this.refreshCredential()
      }
    } finally {
      if (!this.disposed) this.patchConnection({ busy: null })
    }
  }

  /** Persist staged developer tools settings without validating, testing, or writing the SiYuan connection. */
  saveDevtools = async (): Promise<void> => {
    if (this.state.devtools.busy !== null || this.disposed) return
    if (!this.state.writable) {
      this.patchDevtools({ feedback: { tone: 'error', key: 'readOnly' } })
      return
    }
    const devtoolsEnabled = this.state.devtools.draftEnabled
    const devtoolsToolLoading = this.state.devtools.draftToolLoading
    const devtoolsEntry = this.state.devtools.draftEntry.trim()
    const previous: SettingsValues = { ...this.state.saved }
    const ops: SettingsPathOp[] = []
    if (devtoolsEnabled !== previous.devtoolsEnabled) {
      ops.push({ op: 'set', path: ['devtoolsEnabled'], value: devtoolsEnabled })
    }
    if (devtoolsToolLoading !== previous.devtoolsToolLoading) {
      ops.push({ op: 'set', path: ['devtoolsToolLoading'], value: devtoolsToolLoading })
    }
    if (devtoolsEntry !== previous.devtoolsEntry.trim()) {
      ops.push({ op: 'set', path: ['devtoolsEntry'], value: devtoolsEntry })
    }

    this.patchDevtools({ busy: 'saving', feedback: null })
    try {
      if (ops.length > 0) {
        const accepted = await this.scopeForm.mutate(ops)
        if (this.disposed) return
        if (!accepted) {
          this.patchDevtools({ feedback: { tone: 'error', key: 'devtoolsSaveFailed' } })
          return
        }
      }
      if (this.disposed) return
      this.setState({
        saved: { ...this.state.saved, devtoolsEnabled, devtoolsToolLoading, devtoolsEntry },
        devtools: {
          ...this.state.devtools,
          draftEnabled: devtoolsEnabled,
          draftToolLoading: devtoolsToolLoading,
          draftEntry: devtoolsEntry,
          feedback: { tone: 'success', key: 'devtoolsSaved' },
        },
      })
    } catch {
      if (!this.disposed) {
        this.syncFromScope()
        this.patchDevtools({ feedback: { tone: 'error', key: 'devtoolsSaveFailed' } })
      }
    } finally {
      if (!this.disposed) this.patchDevtools({ busy: null })
    }
  }

  private async writeToken(token: string, remove: boolean): Promise<boolean> {
    if (remove) {
      const result = await this.remote.credentials.unset(TOKEN_REF)
      return credentialAccepted(result)
    }
    if (token === '') return true
    const result = await this.remote.credentials.set(TOKEN_REF, token)
    if (!credentialAccepted(result)) return false
    const view = await this.fetchCredential()
    if (view === undefined || view.configured) return true
    // The store still reports no token after a successful acknowledgement: remove the write before rolling back config.
    if (!this.state.connection.tokenConfigured) {
      try {
        await this.remote.credentials.unset(TOKEN_REF)
      } catch {
        // Preserve the original save failure.
      }
    }
    return false
  }

  private async rollbackConfig(ops: readonly SettingsPathOp[]): Promise<boolean> {
    if (ops.length === 0) return true
    try {
      return await this.scopeForm.mutate(ops)
    } catch {
      return false
    }
  }

  /** Release subscriptions and abort in-flight connection and developer tools tests. */
  dispose(): void {
    this.disposed = true
    this.connectionAbort?.abort()
    this.devtoolsAbort?.abort()
    for (const dispose of this.disposers.splice(0)) dispose()
    this.listeners.clear()
  }

  private patchConnection(patch: Partial<ConnectionState>): void {
    this.setState({ connection: { ...this.state.connection, ...patch } })
  }

  private patchDevtools(patch: Partial<DevtoolsState>): void {
    this.setState({ devtools: { ...this.state.devtools, ...patch } })
  }

  private setState(patch: Partial<SettingsState>): void {
    if (this.disposed) return
    this.state = { ...this.state, ...patch }
    for (const listener of Array.from(this.listeners)) {
      if (this.disposed) break
      listener()
    }
  }

  private syncFromScope(): void {
    if (this.disposed) return
    const snapshot = this.scopeForm.getSnapshot()
    if (snapshot.status !== 'ready') {
      this.setState({ phase: snapshot.status, writable: snapshot.writable })
      return
    }
    const saved = decodeSettings(snapshot)
    const previousSavedUrl = normalizeUrl(this.state.saved.url) ?? this.state.saved.url
    const previousDraftUrl = normalizeUrl(this.state.connection.draftUrl) ?? this.state.connection.draftUrl.trim()
    const clean = previousDraftUrl === previousSavedUrl
      && this.state.connection.draftEnabled === this.state.saved.enabled
      && this.state.connection.draftToolLoading === this.state.saved.toolLoading
      && this.state.devtools.draftEnabled === this.state.saved.devtoolsEnabled
      && this.state.devtools.draftToolLoading === this.state.saved.devtoolsToolLoading
      && this.state.devtools.draftEntry.trim() === this.state.saved.devtoolsEntry.trim()
    this.setState({
      phase: 'ready',
      writable: snapshot.writable,
      saved,
      ...(clean ? {
        connection: {
          ...this.state.connection,
          draftEnabled: saved.enabled,
          draftUrl: saved.url,
          draftToolLoading: saved.toolLoading,
        },
        devtools: {
          ...this.state.devtools,
          draftEnabled: saved.devtoolsEnabled,
          draftToolLoading: saved.devtoolsToolLoading,
          draftEntry: saved.devtoolsEntry,
        },
      } : {}),
    })
  }

  private async fetchCredential(): Promise<{ configured: boolean; writable: boolean } | undefined> {
    try {
      const response = await this.remote.credentials.describe([TOKEN_REF])
      if (!response.ok) return undefined
      const view = response.value?.[TOKEN_REF]
      return { configured: view?.configured === true, writable: view?.writable !== false }
    } catch {
      return undefined
    }
  }

  private async refreshCredential(): Promise<void> {
    const sequence = ++this.credentialRead
    const view = await this.fetchCredential()
    if (this.disposed || sequence !== this.credentialRead || view === undefined) return
    const patch: Partial<ConnectionState> = {
      tokenConfigured: view.configured,
      tokenWritable: view.writable,
    }
    if (!view.configured && this.state.connection.removeToken) patch.removeToken = false
    this.patchConnection(patch)
  }

  private validateConnectionDrafts(): { url: string; token: string } | { error: Feedback } {
    const { connection, saved } = this.state
    const url = normalizeUrl(connection.draftUrl)
    if (url === undefined) return { error: { tone: 'error', key: 'invalidURL' } }

    const tokenInput = connection.tokenInput.trim()
    if (tokenInput !== '') {
      const token = normalizeTokenValue(tokenInput)
      if (token === undefined) return { error: { tone: 'error', key: 'invalidToken' } }
      return { url, token }
    }
    if (connection.removeToken) return { url, token: '' }
    if (connection.tokenConfigured) {
      // Never reuse the saved token against a different endpoint: ask for a new token or explicit removal.
      const savedUrl = normalizeUrl(saved.url) ?? saved.url
      if (savedUrl !== url) return { error: { tone: 'error', key: 'changedURL' } }
    }
    // SiYuan's API token is optional: without a saved or typed token, test and save as an unauthenticated connection.
    return { url, token: '' }
  }
}