/**
 * Browser half of the SiYuan plugin: registers the connection settings copy, injects the card stylesheet, and adds
 * the settings card to the SiYuan bundle page slot (`plugins.bundle.config`).
 */
import { SettingsCard } from './SettingsCard'
import { SettingsController } from './controller'
import type { ClientContext } from './context'
import { DICTIONARIES, NS } from './locales'
import { STYLES } from './styles'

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
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'siyuan: locale')
  ctx.effect(() => injectStyles(STYLES), 'siyuan: styles')

  const controller = new SettingsController(ctx)
  ctx.effect(() => () => { controller.dispose() }, 'siyuan: settings controller')

  ctx.effect(() => ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: 'dsh-siyuan-connector',
    locale: NS,
    inject: () => ({ controller }),
  }, SettingsCard)), 'siyuan: settings card')
}