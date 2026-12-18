---
description: "Connect SiYuan's built-in MCP server to DeepSeek Harness with a native connector settings page, optional API token storage, and on-demand tool loading."
kind: "package-bundle"
---

# dsh-siyuan-connector

[简体中文](README.zh-CN.md) | English

[![CI](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml/badge.svg)](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-siyuan-connector.svg)](https://www.npmjs.com/package/dsh-siyuan-connector)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Connect [SiYuan](https://github.com/siyuan-note/siyuan)'s built-in streamable HTTP MCP server to DeepSeek Harness. The plugin registers SiYuan with DSH's shared MCP manager, adds a connection card under **Plugins**, and guides the model to use the `mcp__siyuan__*` tools. Changes apply immediately without restarting DSH.

![SiYuan connector settings](docs/preview.svg)

## Install

Requires DeepSeek Harness `^0.3.0-rc.3` and a running SiYuan instance with its built-in MCP server reachable (default `http://127.0.0.1:6806/mcp`).

Install from npm (recommended):

```sh
# DSH desktop
dsh plugin --profile desktop add dsh-siyuan-connector

# DSH web
dsh plugin --profile web add dsh-siyuan-connector
```

Replace `desktop` or `web` with your profile name if different. You can also open **Plugins → Add plugin** in DSH and enter `dsh-siyuan-connector`.

After enabling the plugin, open **Plugins → Installed → SiYuan** to reach the **SiYuan connection** card.

<details>
<summary>Install from source</summary>

Requires Node.js 22.18+ and pnpm.

```sh
git clone https://github.com/svchord/dsh-siyuan-connector.git
cd dsh-siyuan-connector
pnpm install
pnpm build
dsh plugin --profile desktop add .
```

</details>

## Features

- **Native connector behavior** — its own plugin row, live `ctx.mcpManager.register`, and model guidance for `mcp__siyuan__*` tools.
- **Settings inside DSH** — edit the MCP URL, choose how tools load, test the connection, and inspect errors from **Plugins**.
- **Optional API token** — stored write-only in DSH's credential store as `SIYUAN_API_TOKEN`; leave it empty when SiYuan has authentication disabled.
- **Flexible tool loading** — `on-demand` (default) keeps the tool catalog out of the prompt until an agent requests it; `eager` exposes all tools up front.
- **Developer tools MCP** — the **Developer tools** tab in the settings card can enable and register `siyuan-devtools` (stdio MCP), on demand by default, through the same `ctx.mcpManager.register`, and test it independently.
- **Eight UI languages** — `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, and `pt`.

## Settings

| Setting | Description |
|---|---|
| **Enabled** | Registers or removes the built-in SiYuan MCP server (`streamable-http`). Enabled by default. |
| **MCP URL** | SiYuan MCP endpoint. HTTPS anywhere, or HTTP on loopback (`localhost`, `127.0.0.1`, `[::1]`); path must end with `/mcp` and contain no credentials, query, or fragment. Default: `http://127.0.0.1:6806/mcp`. |
| **SiYuan API token** | Optional and write-only, stored in DSH credentials as `SIYUAN_API_TOKEN`. Find it in SiYuan under **Settings → Authentication**. Leave blank to keep an existing token, or tick **Remove token on save** to delete it. Changing the URL requires a new token or removal of the saved token. |
| **Tool loading** | `on-demand` loads SiYuan's tool catalog first and lets each agent load tools as needed. `eager` adds all `mcp__siyuan__*` tools directly. |
| **Test connection** | Probes the entered URL and token from the Host plugin and reports the SiYuan version and available tool count, or an actionable error. |
| **Developer tools → Enable developer tools MCP** | Registers `siyuan-devtools` (stdio MCP) as `mcp__siyuan-devtools__*`. Enabled by default. |
| **Developer tools → Tool loading** | Controls developer tools loading; defaults to `on-demand`. |
| **Developer tools → Developer tools entry** | Optional absolute path to `siyuan-devtools-mcp.js`; when empty, the plugin uses the bundled `siyuan-devtools` package directly (no `npx` fallback). |
| **Developer tools → Test connection** | Runs the `siyuan-devtools` MCP handshake and tool discovery from the Host plugin with the entered entry (or the fallback order when empty), without launching the SiYuan client; reports the version and tool count, and shows a copyable diagnostic log on failure. |

Each tab owns independent draft, test, save, discard, and feedback state; saving or testing one tab validates and writes only that tab and never surfaces the other tab's errors. **Save** updates the plugin row's volatile config (persisted to the profile's `cordis.patch.yml`), and the connection tab's token goes to DSH credentials. The MCP manager picks up changes immediately; adding, removing, or rotating a token re-registers the server or refreshes its `Authorization` header without a restart.

### Configuration file

Use the settings page for normal changes. To pin values in the profile's `cordis.patch.yml` or a deployment overlay, override the `id: siyuan` row:

```yaml
- id: siyuan
  config:
    enabled: true
    url: http://127.0.0.1:6806/mcp
    toolLoading: on-demand
    devtoolsEnabled: true
    devtoolsToolLoading: on-demand
    devtoolsEntry: ''
```

The API token is never written to the config file. With a stored token, the Host registers `Authorization: Token ${credential:SIYUAN_API_TOKEN}`, resolved by the MCP manager from DSH's credential store (or from the `SIYUAN_API_TOKEN` environment fallback). Without a token, the server is registered without an `Authorization` header for SiYuan workspaces that have authentication disabled.

To expose only some tools, configure **Settings → Capabilities → MCP exposure** in SiYuan; the connector follows SiYuan's advertised tool list.

## Notes

- SiYuan uses API tokens, not OAuth, so there is no OAuth account section. Connection state appears in the settings card and the MCP server status.
- Tool selection is controlled in SiYuan; the plugin does not provide per-tool toggles.
- The plugin appears as its own row under **Plugins → Installed** rather than in DSH's fixed list of official connectors or custom MCP servers.

## Development

```sh
pnpm install
pnpm check        # typecheck, build, declarations, and Vitest
pnpm run lint     # oxlint
pnpm run lint:pack
pnpm run check:pack
pnpm run smoke:dsh
pnpm build        # rebuild lib/ bundles and declarations
pnpm typecheck    # tsc -p tsconfig.json && tsc -p tsconfig.client.json
```

- Host code lives in `src/index.ts`, `src/siyuan.ts`, and `src/settings-route.ts`; the browser UI lives in `src/client/`; shared URL/token rules are in `src/shared.ts`.
- `pnpm build` bundles the Host as `lib/index.js` (Node ESM, official `@deepseek-ai/*` packages external) and the browser half as `lib/client.js` (CJS wrapped in DSH's `window.__ModuleLoader__.load` envelope) with tsdown, then generates declarations with `tsc`.
- Tests live in `tests/index.spec.ts` and `tests/plugin.spec.ts` and use Vitest. They cover plugin logic, a real Cordis Context mount/unmount lifecycle, and the built client bundle.

<details>
<summary>Implementation notes</summary>

- `cordis.patch.yml` inserts one row (`id: siyuan`, `name: dsh-siyuan-connector`). `src/index.ts` exports `name`, `inject`, `Config`, and `apply`; `apply` registers the streamable HTTP MCP server and adds model guidance through `ctx.systemPrompt.section`, withdrawing both on unload.
- `Config.enabled`, `Config.url`, `Config.toolLoading`, and the developer tools fields are volatile and exposed through Settings. Changes trigger a volatile update and re-register the affected server (or remove it when disabled). `src/devtools.ts` resolves the developer tools launch in order: `devtoolsEntry`, `SIYUAN_DEVTOOLS_MCP_ENTRY`, then the bundled `siyuan-devtools` package.
- The authenticated test route `POST /api/dsh-siyuan-connector/test` probes SiYuan through DSH's official MCP client stack (15-second timeout, no redirects) and returns the version and tool count or a coded error. Stored tokens never leave the Host.
- The browser half registers the `plugins.bundle.config` slot and the `siyuanConnection` locale namespace in eight languages. Settings writes are atomic: config is written first and rolled back if the token update fails.
- Runtime dependencies are `@deepseek-ai/schemastery`; other `@deepseek-ai/dsh-*` packages ship with DSH and are declared as peer dependencies.

</details>

<details>
<summary>Release process</summary>

- **Local checks**: Husky runs commitlint on commit messages and checks commits on push. Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`.
- **CI**: Ubuntu/Windows on Node 22/24/26 run `pnpm run check` and `pnpm run build`; a package job runs whitespace checks, lint, `publint`, tarball contents checks, and a real isolated DSH profile smoke test.
- **Releases**: release-please manages version bumps and changelogs. Merging a Release PR creates the `vX.Y.Z` tag and GitHub Release, re-runs checks, then runs `pnpm stage publish --access public --no-git-checks`. A maintainer approves the staged version on npmjs.com.
- **Versioning**: while on 0.x, `feat` bumps minor, `fix` bumps patch, and breaking changes bump minor.

</details>

## Credits

Derived from [siyuan-note/siyuan-dsh-plugin](https://github.com/siyuan-note/siyuan-dsh-plugin) v0.3.0 (upstream commit c59488f), ported to DeepSeek Harness `0.3.0-rc.3`. See [CHANGELOG.md](CHANGELOG.md) for the version history.