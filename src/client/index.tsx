/**
 * Browser half of the SiYuan plugin: registers the connection settings copy, injects the card stylesheet, and adds
 * the settings card to the SiYuan bundle page slot (`plugins.bundle.config`).
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { SettingsCard } from './SettingsCard.tsx'
import { SettingsController } from './controller.ts'
import type { ClientRemoteFace } from './context.ts'
import { DICTIONARIES, NS } from './locales.ts'
import { STYLES } from './styles.ts'

/** Services required from the browser client; missing any keeps this plugin waiting. */
export const inject = ['slots', 'locale', 'configForms', 'remote', 'remote.credentials']

function injectStyles(css: string): () => void {
  const element = document.createElement('style')
  element.dataset.dshSiyuanConnector = 'settings'
  element.textContent = css
  document.head.appendChild(element)
  return () => { element.remove() }
}

/**
 * Mount the SiYuan connection settings card and its locale dictionaries.
 * @param ctx - browser plugin context.
 */
export function apply(ctx: Context): void {
  for (const locale of Object.keys(DICTIONARIES) as (keyof typeof DICTIONARIES)[]) {
    ctx.effect(() => ctx.locale.register(NS, locale, DICTIONARIES[locale]), `siyuan: locale ${locale}`)
  }
  ctx.effect(() => injectStyles(STYLES), 'siyuan: styles')

  const controller = new SettingsController({
    configForms: ctx.configForms,
    remote: ctx.remote as unknown as ClientRemoteFace,
  })
  ctx.effect(() => () => { controller.dispose() }, 'siyuan: settings controller')

  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: 'dsh-siyuan-connector',
    locale: NS,
    inject: () => ({ controller }),
  }, SettingsCard))
}