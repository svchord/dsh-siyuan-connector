/**
 * Minimal type surface of the browser services this plugin injects. DSH provides these services at runtime; typing
 * only what the settings page touches keeps the client bundle free of private package imports.
 */

/** Client-side sync state of one settings namespace. */
export interface ConfigSnapshot {
  /** `loading` until the first accepted section, `ready` while one stands, `unavailable` when not exposed. */
  status: 'loading' | 'ready' | 'unavailable'
  /** Last accepted schema-resolved section; undefined before the first acceptance. */
  value: unknown
  /** Whether the Host document accepts writes. */
  writable: boolean
  /** Revision fencing the next write; undefined before the first Host view. */
  revision?: number | undefined
}

/** One staged field operation accepted by the settings namespace. */
export type SettingsPathOp =
  | { op: 'set'; path: readonly string[]; value: unknown }
  | { op: 'unset'; path: readonly string[] }

/** Accepted values and serialized writes of one settings namespace. */
export interface ConfigScope {
  getSnapshot(): ConfigSnapshot
  subscribe(listener: () => void): () => void
  mutate(ops: readonly SettingsPathOp[], expectedRevision?: number): Promise<boolean>
}

/** Credential metadata shown by configuration surfaces; never carries the secret value. */
export interface CredentialView {
  configured: boolean
  writable?: boolean
  source?: string
  masked?: string
}

/** Remote credentials namespace exposed to browser plugins. */
export interface CredentialsRemote {
  describe(refs: readonly string[]): Promise<{ ok: boolean; value?: Record<string, CredentialView> }>
  set(ref: string, value: string): Promise<unknown>
  unset(ref: string): Promise<unknown>
}

/** Remote facade injected into browser plugins. */
export interface ClientRemote {
  credentials: CredentialsRemote
  $on(event: string, listener: (...args: unknown[]) => void): () => void
}

/** Locale reader bound to one dictionary namespace. */
export type Translate = (key: string, params?: Record<string, string | number>) => string

/** Locale service of the browser client. */
export interface LocaleService {
  register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void
  bind(namespace: string): Translate
}

/** Keyed slot registration accepted by the plugin manager page. */
export interface SlotRegistration {
  name: string
  key: string
  locale: string
  inject: () => Record<string, unknown>
}

/** Slot service of the browser client. */
export interface SlotsService {
  inject(name: string, register: () => (() => void)): () => void
  register(options: SlotRegistration, component: unknown): () => void
}

/** Browser plugin context: the subset of DSH services the SiYuan client uses. */
export interface ClientContext {
  configForms: { get(namespace: string): ConfigScope }
  remote: ClientRemote
  locale: LocaleService
  slots: SlotsService
  effect(callback: () => (() => void) | void, label?: string): void
}