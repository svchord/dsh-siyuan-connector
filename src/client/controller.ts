/**
 * Settings page controller: owns the staged draft, saves it to the volatile config namespace plus the credential
 * store, and drives the Host connection test. React reads snapshots through `useSyncExternalStore`.
 */
import {
  DEFAULT_URL,
  SERVER_NAME,
  TEST_ROUTE,
  TOKEN_REF,
  isSiYuanErrorCode,
  normalizeTokenValue,
  parseEndpointUrl,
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
  url: string
  toolLoading: ToolLoading
}

/** Inline feedback rendered under the form fields. */
export interface Feedback {
  tone: 'success' | 'error'
  key: MessageKey
  params?: Record<string, string | number>
}

/** What one test request sends to the Host route. */
export interface TestDraft {
  url: string
  token: string
  removeToken: boolean
}

/** Immutable snapshot rendered by the settings card. */
export interface SettingsState {
  phase: 'loading' | 'ready' | 'unavailable'
  writable: boolean
  saved: SettingsValues
  draftUrl: string
  draftToolLoading: ToolLoading
  tokenInput: string
  removeToken: boolean
  tokenConfigured: boolean
  tokenWritable: boolean
  busy: 'saving' | 'testing' | null
  feedback: Feedback | null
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
  const url = typeof value.url === 'string' && value.url.trim() !== '' ? value.url : DEFAULT_URL
  const toolLoading: ToolLoading = value.toolLoading === 'eager' ? 'eager' : 'on-demand'
  return { url, toolLoading }
}

/**
 * Whether the settings form holds changes not yet committed to the Host.
 * @param state - current controller snapshot.
 * @returns true when a save would write something.
 */
export function isDirty(state: SettingsState): boolean {
  const url = normalizeUrl(state.draftUrl) ?? state.draftUrl.trim()
  const savedUrl = normalizeUrl(state.saved.url) ?? state.saved.url
  if (url !== savedUrl || state.draftToolLoading !== state.saved.toolLoading) return true
  if (state.removeToken) return state.tokenConfigured
  return state.tokenInput.trim() !== ''
}

/**
 * Ask the Host plugin to probe SiYuan with this draft.
 * @param draft - endpoint, optional replacement token (blank keeps the saved token), and pending removal flag.
 * @param signal - abort signal owned by the controller.
 * @returns the Host reply.
 */
export async function callTestRoute(draft: TestDraft, signal: AbortSignal): Promise<TestResponse> {
  let response: Response
  try {
    response = await fetch(`.${TEST_ROUTE}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    return { ok: false, error: { code: 'unreachable', message: 'Could not reach the Host plugin route.' } }
  }
  if (!response.ok) {
    return { ok: false, error: { code: 'unavailable', message: `Host route answered ${String(response.status)}.` } }
  }
  const body: unknown = await response.json().catch(() => undefined)
  if (!isRecord(body) || typeof body.ok !== 'boolean') {
    return { ok: false, error: { code: 'unavailable', message: 'Invalid reply from the Host plugin route.' } }
  }
  if (body.ok) {
    const value = isRecord(body.value) ? body.value : {}
    const toolCount = typeof value.toolCount === 'number' ? value.toolCount : 0
    const version = typeof value.version === 'string' ? value.version : undefined
    return { ok: true, value: version === undefined ? { toolCount } : { version, toolCount } }
  }
  const error = isRecord(body.error) ? body.error : {}
  const code: SiYuanErrorCode = isSiYuanErrorCode(error.code) ? error.code : 'unavailable'
  const message = typeof error.message === 'string' ? error.message : 'Connection test failed.'
  return { ok: false, error: { code, message } }
}

/** Reactive settings controller for the SiYuan connection card. */
export class SettingsController {
  private readonly scope: SettingsClientContext['configForms']
  private readonly remote: SettingsClientContext['remote']
  private readonly listeners = new Set<() => void>()
  private readonly disposers: Array<() => void> = []
  private readonly scopeForm: ReturnType<SettingsClientContext['configForms']['get']>
  private state: SettingsState = {
    phase: 'loading',
    writable: false,
    saved: { url: DEFAULT_URL, toolLoading: 'on-demand' },
    draftUrl: DEFAULT_URL,
    draftToolLoading: 'on-demand',
    tokenInput: '',
    removeToken: false,
    tokenConfigured: false,
    tokenWritable: false,
    busy: null,
    feedback: null,
  }
  private disposed = false
  private credentialRead = 0
  private abort: AbortController | null = null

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

  /** Stage a new MCP URL. */
  setUrl = (draftUrl: string): void => {
    this.setState({ draftUrl, feedback: null })
  }

  /** Stage a new tool loading mode. */
  setToolLoading = (draftToolLoading: ToolLoading): void => {
    this.setState({ draftToolLoading, feedback: null })
  }

  /** Stage a replacement API token; typing clears a pending removal. */
  setToken = (tokenInput: string): void => {
    this.setState({ tokenInput, removeToken: false, feedback: null })
  }

  /** Stage or cancel removal of the saved token; removal wins over any typed token. */
  setRemoveToken = (removeToken: boolean): void => {
    this.setState({ removeToken, tokenInput: removeToken ? '' : this.state.tokenInput, feedback: null })
  }

  /** Drop staged edits and return to the committed values. */
  discard = (): void => {
    this.setState({
      draftUrl: this.state.saved.url,
      draftToolLoading: this.state.saved.toolLoading,
      tokenInput: '',
      removeToken: false,
      feedback: null,
    })
  }

  /** Probe the staged connection through the Host test route. */
  test = async (): Promise<void> => {
    if (this.state.busy !== null || this.disposed) return
    const validated = this.validateDrafts()
    if ('error' in validated) {
      this.setState({ feedback: validated.error })
      return
    }
    this.setState({ busy: 'testing', feedback: null })
    const controller = new AbortController()
    this.abort = controller
    try {
      const reply = await callTestRoute({
        url: validated.url,
        token: validated.token,
        removeToken: this.state.removeToken,
      }, controller.signal)
      if (this.disposed || controller.signal.aborted) return
      if (reply.ok) {
        this.setState({ feedback: { tone: 'success', key: 'connected', params: { count: reply.value.toolCount } } })
      } else {
        this.setState({ feedback: { tone: 'error', key: reply.error.code } })
      }
    } catch {
      if (!controller.signal.aborted && !this.disposed) {
        this.setState({ feedback: { tone: 'error', key: 'unreachable' } })
      }
    } finally {
      if (this.abort === controller) this.abort = null
      if (!this.disposed) this.setState({ busy: null })
    }
  }

  /** Persist staged settings to the volatile config namespace and the credential store. */
  save = async (): Promise<void> => {
    if (this.state.busy !== null || this.disposed) return
    if (!this.state.writable) {
      this.setState({ feedback: { tone: 'error', key: 'readOnly' } })
      return
    }
    const validated = this.validateDrafts()
    if ('error' in validated) {
      this.setState({ feedback: validated.error })
      return
    }
    const { url, token } = validated
    const toolLoading = this.state.draftToolLoading
    const previous: SettingsValues = { ...this.state.saved }
    const ops: SettingsPathOp[] = []
    const rollbackOps: SettingsPathOp[] = []
    const savedUrl = normalizeUrl(previous.url) ?? previous.url
    if (url !== savedUrl) {
      ops.push({ op: 'set', path: ['url'], value: url })
      rollbackOps.push({ op: 'set', path: ['url'], value: previous.url })
    }
    if (toolLoading !== previous.toolLoading) {
      ops.push({ op: 'set', path: ['toolLoading'], value: toolLoading })
      rollbackOps.push({ op: 'set', path: ['toolLoading'], value: previous.toolLoading })
    }
    const removeToken = this.state.removeToken

    this.setState({ busy: 'saving', feedback: null })
    let configApplied = false
    try {
      if (ops.length > 0) {
        const accepted = await this.scopeForm.mutate(ops)
        if (!accepted) {
          if (!this.disposed) this.setState({ feedback: { tone: 'error', key: 'saveFailed' } })
          return
        }
        configApplied = true
      }

      const tokenStored = await this.writeToken(token, removeToken)
      if (!tokenStored) {
        if (configApplied) await this.rollbackConfig(rollbackOps)
        if (!this.disposed) {
          this.syncFromScope()
          this.setState({ feedback: { tone: 'error', key: 'saveFailed' } })
          await this.refreshCredential()
        }
        return
      }

      if (!this.disposed) {
        const saved: SettingsValues = { url, toolLoading }
        this.setState({
          saved,
          draftUrl: url,
          draftToolLoading: toolLoading,
          tokenInput: '',
          removeToken: false,
          feedback: { tone: 'success', key: 'saved' },
        })
        await this.refreshCredential()
      }
    } catch {
      // Compensate the config write so a failed credential write never leaves half-applied settings.
      if (configApplied) await this.rollbackConfig(rollbackOps)
      if (!this.disposed) {
        this.syncFromScope()
        this.setState({ feedback: { tone: 'error', key: 'saveFailed' } })
        await this.refreshCredential()
      }
    } finally {
      if (!this.disposed) this.setState({ busy: null })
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
    if (!this.state.tokenConfigured) {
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

  /** Release subscriptions and abort an in-flight test. */
  dispose(): void {
    this.disposed = true
    this.abort?.abort()
    for (const dispose of this.disposers.splice(0)) dispose()
    this.listeners.clear()
  }

  private setState(patch: Partial<SettingsState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of Array.from(this.listeners)) listener()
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
    const previousDraftUrl = normalizeUrl(this.state.draftUrl) ?? this.state.draftUrl.trim()
    const clean = previousDraftUrl === previousSavedUrl
      && this.state.draftToolLoading === this.state.saved.toolLoading
    this.setState({
      phase: 'ready',
      writable: snapshot.writable,
      saved,
      ...(clean ? { draftUrl: saved.url, draftToolLoading: saved.toolLoading } : {}),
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
    const patch: Partial<SettingsState> = {
      tokenConfigured: view.configured,
      tokenWritable: view.writable,
    }
    if (!view.configured && this.state.removeToken) patch.removeToken = false
    this.setState(patch)
  }

  private validateDrafts(): { url: string; token: string } | { error: Feedback } {
    const url = normalizeUrl(this.state.draftUrl)
    if (url === undefined) return { error: { tone: 'error', key: 'invalidURL' } }

    const tokenInput = this.state.tokenInput.trim()
    if (tokenInput !== '') {
      const token = normalizeTokenValue(tokenInput)
      if (token === undefined) return { error: { tone: 'error', key: 'invalidToken' } }
      return { url, token }
    }
    if (this.state.removeToken) return { url, token: '' }
    if (this.state.tokenConfigured) {
      // Never reuse the saved token against a different endpoint: ask for a new token or explicit removal.
      const savedUrl = normalizeUrl(this.state.saved.url) ?? this.state.saved.url
      if (savedUrl !== url) return { error: { tone: 'error', key: 'changedURL' } }
    }
    // SiYuan's API token is optional: without a saved or typed token, test and save as an unauthenticated connection.
    return { url, token: '' }
  }
}