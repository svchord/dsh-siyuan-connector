/**
 * SiYuan plugin: registers SiYuan's built-in MCP server (`/mcp`) with the shared MCP manager for this plugin's lifetime,
 * tells the model to call it the SiYuan plugin, and serves the connection test behind its settings page. The manager
 * owns connection, credential templates, and tool loading; the server's `mcp__siyuan__*` tools are listed in the
 * system prompt according to `toolLoading`.
 * @module dsh-siyuan-connector
 */
import z from '@deepseek-ai/schemastery'
import type { Context, Volatile } from '@deepseek-ai/cordis'
// Side-effect type imports: Context augmentations for the Host services this plugin uses.
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-credentials'
import type { CredentialRef } from '@deepseek-ai/dsh-credentials/types'
import type {} from '@deepseek-ai/dsh-mcp-client'
import type {} from '@deepseek-ai/dsh-mcp-manager'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { DEVTOOLS_SERVER_NAME, DEFAULT_URL, SERVER_NAME, TOKEN_REF, type ToolLoading } from './shared.ts'
import { resolveDevtoolsLaunch } from './devtools.ts'
import { registerDevtoolsTestRoute, registerTestRoute } from './settings-route.ts'

/** Runtime configuration schema for the SiYuan plugin; all fields are volatile and edited from its settings page. */
export interface Config {
  /** Whether the built-in SiYuan MCP server is registered. */
  enabled: Volatile<boolean>
  /** Streamable HTTP MCP endpoint; defaults to SiYuan's local endpoint. */
  url: Volatile<string>
  /** `on-demand` keeps SiYuan's tools hidden from each agent until it loads them; `eager` sends all of them. */
  toolLoading: Volatile<ToolLoading>
  /** Whether the SiYuan developer tools stdio MCP server is registered alongside the built-in server. */
  devtoolsEnabled: Volatile<boolean>
  /** `on-demand` keeps developer tools hidden until an agent loads them; `eager` sends all of them. */
  devtoolsToolLoading: Volatile<ToolLoading>
  /** Optional absolute path to siyuan-devtools-mcp.js; empty uses the bundled package. */
  devtoolsEntry: Volatile<string>
}

/** Plugin name. */
export const name = 'siyuan'

/** Services the server registration, its model guidance, credential lookup, and connection test route register with. */
export const inject = ['mcpManager', 'mcpClientHost', 'systemPrompt', 'credentials']

// One shared connection per Host: a fixed server name keeps tool names stable.
const GUIDANCE = 'Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP.'
  + ' Tools named `mcp__siyuan-devtools__*` come from the same plugin\'s developer tools server and inspect or drive the SiYuan desktop client and pages.'
  + ' If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.'

/** Settings-exposed configuration of the SiYuan plugin. */
export const Config = z.object({
  enabled: z.boolean().default(true)
    .description('Whether to register the SiYuan built-in MCP server.')
    .volatile(),
  url: z.string().default(DEFAULT_URL)
    .description('SiYuan MCP endpoint; an HTTPS address or a local loopback HTTP address ending in /mcp.')
    .volatile(),
  toolLoading: z.union(['eager', 'on-demand']).default('on-demand')
    .description('Whether SiYuan MCP tools load eagerly or on demand.')
    .volatile(),
  devtoolsEnabled: z.boolean().default(true)
    .description('Whether to register the SiYuan developer tools MCP server.')
    .volatile(),
  devtoolsToolLoading: z.union(['eager', 'on-demand']).default('on-demand')
    .description('Whether SiYuan developer tools load eagerly or on demand.')
    .volatile(),
  devtoolsEntry: z.string().default('')
    .description('Optional absolute path to siyuan-devtools-mcp.js; empty uses the bundled package.')
    .volatile(),
})

/**
 * Register the SiYuan server, its naming guidance, and the settings-page test route; all are withdrawn when the
 * plugin unloads. Edits to the volatile `enabled`, `url`, or `toolLoading` fields, and adding or removing the stored
 * API token, re-register or unregister the server live. The token is optional: without one the server is registered
 * with no auth header.
 * @param ctx - Context carrying the MCP manager, system prompt, and credential service.
 * @param config - Live endpoint and tool loading references.
 */
export function apply(ctx: Context, config: Config): void {
  let disposeServer: (() => void) | undefined
  let disposeDevtools: (() => void) | undefined
  let registeredWithToken: boolean | undefined
  let sequence = 0

  const registerServer = (withToken: boolean): void => {
    disposeServer?.()
    disposeServer = undefined
    registeredWithToken = undefined
    if (!config.enabled.get()) return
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
      ctx.logger.error('siyuan: failed to register the MCP server')
      ctx.logger.error(error)
    }
  }

  const registerDevtools = (): void => {
    disposeDevtools?.()
    disposeDevtools = undefined
    if (!config.devtoolsEnabled.get()) return
    try {
      const launch = resolveDevtoolsLaunch({
        entry: config.devtoolsEntry.get(),
        env: process.env,
      })
      if (launch === undefined) {
        ctx.logger.error('siyuan: bundled siyuan-devtools package entry could not be resolved; reinstall the plugin or set devtoolsEntry')
        return
      }
      disposeDevtools = ctx.mcpManager.register(DEVTOOLS_SERVER_NAME, {
        transport: 'stdio',
        command: launch.command,
        args: launch.args,
        env: launch.env,
        toolLoading: config.devtoolsToolLoading.get(),
      })
    } catch (error) {
      ctx.logger.error('siyuan: failed to register the developer tools MCP server')
      ctx.logger.error(error)
    }
  }

  const applyRegistration = (withToken: boolean, force: boolean): void => {
    registerServer(withToken)
    if (force) registerDevtools()
  }

  const sync = (force: boolean): void => {
    const run = ++sequence
    void ctx.credentials.resolve(TOKEN_REF as CredentialRef).then(
      (stored) => {
        if (run !== sequence) return
        const withToken = (stored?.value.trim() ?? '') !== ''
        // A token rotation is handled by the manager's credential template; only presence changes need a re-register.
        if (!force && registeredWithToken === withToken) return
        applyRegistration(withToken, force)
      },
      (error: unknown) => {
        if (run !== sequence) return
        ctx.logger.error('siyuan: failed to read the stored token')
        ctx.logger.error(error)
        if (registeredWithToken === undefined) applyRegistration(false, force)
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
      disposeDevtools?.()
      disposeDevtools = undefined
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
    scope.effect(() => {
      const disposeTest = registerTestRoute(scope.connection, scope.credentials, scope.mcpClientHost, config)
      const disposeDevtoolsTest = registerDevtoolsTestRoute(scope.connection, scope.mcpClientHost)
      return () => {
        disposeTest()
        disposeDevtoolsTest()
      }
    }, 'siyuan: settings test routes')
  })
}