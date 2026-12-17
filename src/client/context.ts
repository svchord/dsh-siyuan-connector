/**
 * Official browser-side type seams used by the SiYuan settings card. The DSH client packages
 * augment `@deepseek-ai/cordis`'s Context with `configForms`, `remote`, `locale`, and `slots`;
 * the credentials Remote namespace is the only runtime face without a published generated type,
 * so its narrow wire shape is declared here.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CredentialInfo, RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'

/** Browser plugin context with every official client service augmentation loaded. */
export type ClientContext = Context

/** Client-side sync state of one settings namespace. */
export type ConfigSnapshot = ConfigFormSnapshot<unknown>

/** One staged field operation accepted by the settings namespace. */
export type SettingsPathOp = SettingsPathOpView

/** Credential methods of the Host credentials Remote namespace. */
export interface CredentialsRemote {
  describe(refs: readonly string[]): Promise<RemoteResult<Record<string, CredentialInfo>>>
  set(ref: string, value: string): Promise<RemoteResult<void>>
  unset(ref: string): Promise<RemoteResult<void>>
}

/** Runtime face of `ctx.remote` used by the settings controller. */
export interface ClientRemoteFace {
  credentials: CredentialsRemote
  $on(event: string, listener: (...args: unknown[]) => void): () => void
}

/** Context subset consumed by {@link SettingsController}. */
export interface SettingsClientContext {
  configForms: Context['configForms']
  remote: ClientRemoteFace
}