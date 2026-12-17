/**
 * SiYuan plugin: registers SiYuan's built-in MCP server (`/mcp`) with the shared MCP manager for this plugin's lifetime,
 * tells the model to call it the SiYuan plugin, and serves the connection test behind its settings page. The manager
 * owns connection, credential templates, and tool loading; the server's `mcp__siyuan__*` tools are listed in the
 * system prompt according to `toolLoading`.
 * @module dsh-siyuan-connector
 */
import z from '@deepseek-ai/schemastery'
import { DEFAULT_URL, SERVER_NAME, TOKEN_REF, type ToolLoading } from './shared'
import { registerTestRoute, type RouteConnection, type RouteCredentials } from './settings-route'

/** Runtime configuration schema for the SiYuan plugin; both fields are volatile and edited from its settings page. */
export interface Config {
  /** Streamable HTTP MCP endpoint; defaults to SiYuan's local endpoint. */
  url: { get(): string }
  /** `on-demand` keeps SiYuan's tools hidden from each agent until it loads them; `eager` sends all of them. */
  toolLoading: { get(): ToolLoading }
}

/** Plugin name. */
export const name = 'siyuan'

/** Services the server registration, its model guidance, and the credential lookup register with. */
export const inject = ['mcpManager', 'systemPrompt', 'credentials']

// One shared connection per Host: a fixed server name keeps tool names stable.
const GUIDANCE = 'Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP.'
  + ' If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.'

/** Settings-exposed configuration of the SiYuan plugin. */
export const Config = z.object({
  url: z.string().default(DEFAULT_URL)
    .description('SiYuan MCP endpoint; an HTTPS address or a local loopback HTTP address ending in /mcp.')
    .volatile(),
  toolLoading: z.union(['eager', 'on-demand']).default('on-demand')
    .description('Whether SiYuan MCP tools load eagerly or on demand.')
    .volatile(),
})

/** Structural face of the Host context this plugin uses. */
interface HostContext {
  effect(callback: () => (() => void) | void, label?: string): void
  mcpManager: {
    register(serverName: string, entry: {
      transport: 'streamable-http'
      url: string
      headers?: Record<string, string>
      toolLoading: ToolLoading
    }): () => void
  }
  systemPrompt: {
    getSectionOrder(sectionName: string): number
    section(section: { name: string; order: number; text: string }): () => void
  }
  credentials: RouteCredentials
  logger?: { error(message: string, error: unknown): void }
  on(event: 'loader/volatile-update', listener: () => void): () => void
  on(event: 'credentials/reference-updated', listener: (ref: string) => void): () => void
  inject(names: readonly string[], callback: (scope: HostScope) => void): void
}

interface HostScope {
  connection: RouteConnection
  effect(callback: () => (() => void) | void, label?: string): void
}

/**
 * Register the SiYuan server, its naming guidance, and the settings-page test route; all are withdrawn when the
 * plugin unloads. Edits to the volatile `url` or `toolLoading` fields, and adding or removing the stored API token,
 * re-register the server live. The token is optional: without one the server is registered with no auth header.
 * @param ctx - Context carrying the MCP manager, system prompt, and credential service.
 * @param config - Live endpoint and tool loading references.
 */
export function apply(ctx: HostContext, config: Config): void {
  let disposeServer: (() => void) | undefined
  let registeredWithToken: boolean | undefined
  let sequence = 0

  const registerServer = (withToken: boolean): void => {
    disposeServer?.()
    disposeServer = undefined
    try {
      disposeServer = ctx.mcpManager.register(SERVER_NAME, {
        transport: 'streamable-http',
        url: config.url.get(),
        // SiYuan's API token is optional; only send Authorization when one is stored.
        headers: withToken ? { Authorization: `Token \${credential:${TOKEN_REF}}` } : {},
        toolLoading: config.toolLoading.get(),
      })
      registeredWithToken = withToken
    } catch (error) {
      registeredWithToken = undefined
      ctx.logger?.error('siyuan: failed to register the MCP server', error)
    }
  }

  const sync = (force: boolean): void => {
    const run = ++sequence
    void ctx.credentials.resolve(TOKEN_REF).then(
      (stored) => {
        if (run !== sequence) return
        const withToken = (stored?.value.trim() ?? '') !== ''
        // A token rotation is handled by the manager's credential template; only presence changes need a re-register.
        if (!force && registeredWithToken === withToken) return
        registerServer(withToken)
      },
      (error: unknown) => {
        if (run !== sequence) return
        ctx.logger?.error('siyuan: failed to read the stored token', error)
        if (registeredWithToken === undefined) registerServer(false)
      },
    )
  }

  ctx.effect(() => {
    const stopVolatile = ctx.on('loader/volatile-update', () => { sync(true) })
    const stopCredentials = ctx.on('credentials/reference-updated', (ref) => {
      if (String(ref) === TOKEN_REF) sync(false)
    })
    sync(true)
    return () => {
      sequence++
      stopVolatile()
      stopCredentials()
      disposeServer?.()
      disposeServer = undefined
      registeredWithToken = undefined
    }
  }, 'siyuan: connection')

  // Sections at one order sort by name, so `siyuan` follows every `mcp…` server section.
  ctx.effect(() => ctx.systemPrompt.section({
    name: SERVER_NAME,
    order: ctx.systemPrompt.getSectionOrder('MCP_SERVERS'),
    text: GUIDANCE,
  }), 'siyuan: model guidance')

  ctx.inject(['connection'], (scope) => {
    scope.effect(
      () => registerTestRoute(scope.connection, ctx.credentials, config),
      'siyuan: settings test route',
    )
  })
}