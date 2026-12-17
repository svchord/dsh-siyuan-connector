---
description: "Connect SiYuan's built-in MCP server to DeepSeek Harness with a native connector settings page, optional API token storage, and on-demand tool loading."
kind: "package-bundle"
---

# dsh-siyuan-connector

[简体中文](README.zh-CN.md) | English

[![CI](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml/badge.svg)](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml)

A lightweight DeepSeek Harness connector for SiYuan. It registers SiYuan's built-in streamable HTTP MCP server with the shared MCP manager, adds a connection settings card to **Plugins**, and guides the model to use `mcp__siyuan__*` tools. No restart is needed when settings change.

## Highlights

- **Same shape as official MCP connectors** — its own plugin row, live `ctx.mcpManager.register`, and model guidance for `mcp__siyuan__*` tools.
- **Settings built into Plugins** — edit the MCP URL and tool loading mode, test the connection, and inspect errors without leaving DSH.
- **Optional API token** — stored write-only in DSH's credential store as `SIYUAN_API_TOKEN`; leave it empty for SiYuan instances without authentication.
- **Flexible tool loading** — keep SiYuan tools out of the prompt until needed (`on-demand`), or load all of them eagerly (`eager`).
- **Eight UI languages** — `zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`.

## Requirements

- DeepSeek Harness `0.3.0-rc.3` or later.
- A running SiYuan instance with its built-in MCP server reachable (default `http://127.0.0.1:6806/mcp`).
- Node.js 22.18+ and pnpm to build from source.

## Install

Clone the repository and add it to a profile:

```sh
git clone https://github.com/svchord/dsh-siyuan-connector.git
dsh plugin --profile desktop add ./dsh-siyuan-connector
```

Alternatively, open **Plugins → Add plugin** and enter the absolute path of the repository directory. Once enabled, **SiYuan** appears under **Plugins → Installed**; open it to reach the **SiYuan connection** card.

## Settings

The settings card edits the live connection without restarting DSH:

| Setting | What it does |
|---|---|
| **MCP URL** | SiYuan MCP endpoint. HTTPS anywhere, or plain HTTP on a loopback host (`localhost`, `127.0.0.1`, `[::1]`), with a path ending in `/mcp` and no credentials, query, or fragment. Defaults to `http://127.0.0.1:6806/mcp`. |
| **SiYuan API token** | Optional and write-only; stored in DSH's credential store under `SIYUAN_API_TOKEN`. Find the token in SiYuan under **Settings → Authentication**. Leave blank if SiYuan has no API token set (no `Authorization` header is sent). Leave blank to keep a saved token, or tick **Remove token on save** to delete it. Changing the URL requires a new token or removal of the saved one. |
| **Tool loading** | `on-demand` (default) keeps SiYuan's tools hidden until the agent loads them; `eager` lists all `mcp__siyuan__*` tools in the system prompt. |
| **Test connection** | Probes the entered URL and token through the Host plugin and reports the SiYuan version and available tool count, or an actionable error. |

**Save** writes the URL and tool loading mode to this plugin row's volatile config (persisted by Settings in the profile's `cordis.patch.yml`) and stores the token in DSH's credential store. The MCP manager picks up changes immediately: volatile config edits and adding or removing a token re-register the server, while rotating an existing token updates the `Authorization: Token …` header through the manager's credential template.

### Configuration file

Use the settings page for normal configuration. To pin values in the profile's `cordis.patch.yml` (or a deployment overlay), override the `id: siyuan` row:

```yaml
- id: siyuan
  config:
    url: http://127.0.0.1:6806/mcp
    toolLoading: on-demand
```

The API token is never written to the config file. When a token is stored, the Host registers `Authorization: Token ${credential:SIYUAN_API_TOKEN}`, resolved by the MCP manager from DSH's credential store (save it from the settings page, or provide `SIYUAN_API_TOKEN` through DSH's credential environment fallback). Without a token, the server is registered with no `Authorization` header and connects to a SiYuan workspace that has authentication disabled.

To expose only some tools, select them in SiYuan under **Settings → Capabilities → MCP exposure**. The connector follows the tool list SiYuan exposes.

## Development

```sh
pnpm install
pnpm check        # typecheck, build, declarations, and run Vitest
pnpm build        # rebuild lib/ bundles and declarations only
pnpm typecheck    # tsc -p tsconfig.json && tsc -p tsconfig.client.json
```

- The source is TypeScript: the Host half lives in `src/index.ts`, `src/siyuan.ts`, and `src/settings-route.ts`; the browser half lives in `src/client/` (`index.tsx`, `SettingsCard.tsx`, `controller.ts`, `locales.ts`, `styles.ts`). `src/shared.ts` holds the URL/token rules, constants, and error-code guards shared by both halves.
- `pnpm build` runs `tsdown` (`tsdown.config.ts`), matching the build tool used by official DSH packages, then generates declarations with `tsc -p tsconfig.types.json` (Host, `lib/types/`) and `tsc -p tsconfig.client.types.json` (client, `lib/types/client/`). The Host is bundled to `lib/index.js` as Node ESM with `@deepseek-ai/schemastery` and all other `@deepseek-ai/*` runtime packages left external. The browser half is bundled to `lib/client.js` as CJS and wrapped in `window.__ModuleLoader__.load` via banner/footer, leaving `react`, `react/jsx-runtime`, and `@deepseek-ai/dsh-client-ui-primitives/client` to DSH's shared module table.
- Tests live in `tests/index.spec.ts` and `tests/plugin.spec.ts` and use Vitest (`vitest.config.ts`), importing the Host source directly from `src/index.ts`. They cover the plugin logic with stubs, a real `@deepseek-ai/cordis` Context mount/unmount lifecycle, and the built client bundle (loaded from `lib/client.js`, so `pnpm test` runs `tsdown` first).

## Release process

The repository uses Conventional Commits and release-please for versioning and changelog generation (ported from `vite-plugin-siyuan`):

- **Local checks** — Husky's `commit-msg` hook runs commitlint on each commit message, and `pre-push` checks the commits added by the push. Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`.
- **CI** (`.github/workflows/ci.yml`) — pushes to `main` and pull requests run Node 22/24/26 on Ubuntu and Windows: `pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm run build`.
- **PR titles** (`.github/workflows/pr-title.yml`) — pull request titles must follow Conventional Commits, because release-please derives version bumps from the squashed PR title.
- **Releases** (`.github/workflows/release-please.yml`) — pushes to `main` let release-please open or update a Release PR that bumps `package.json`, `CHANGELOG.md`, and `.release-please-manifest.json`. Merging it creates the `vX.Y.Z` tag and GitHub Release, re-runs `pnpm run check`, then runs `pnpm stage publish --access public --no-git-checks` (`prepack` builds automatically).
- **Versioning** — `bump-minor-pre-major: true`: while on 0.x, `feat` bumps minor, `fix` bumps patch, and breaking changes (`!` or `BREAKING CHANGE`) bump minor.
- **npm staged publish** — uses OIDC trusted publishing. Configure this repository's workflow as a trusted publisher for the npm package and enable only “npm stage publish”; a maintainer approves the staged version on npmjs.com with WebAuthn before it goes live. If OIDC returns 404, follow the workflow comment to fall back to a granular `NPM_TOKEN`.

## Implementation notes

- **Host half** — `cordis.patch.yml` inserts one row for the plugin (`id: siyuan`, `name: dsh-siyuan-connector`), and `src/index.ts` exports `name`, `inject`, `Config`, and `apply`. `apply` calls `ctx.mcpManager.register('siyuan', { transport: 'streamable-http', url, headers, toolLoading })` and adds model guidance with `ctx.systemPrompt.section`; both are withdrawn when the plugin unloads. `Config.url` and `Config.toolLoading` are volatile fields, so Settings exposes the `siyuan` namespace and edits trigger `loader/volatile-update`, which re-registers the server. The plugin also injects `credentials`, checks `ctx.credentials.resolve(SIYUAN_API_TOKEN)`, registers `Authorization: Token ${credential:SIYUAN_API_TOKEN}` when a token exists or `headers: {}` otherwise, and listens to `credentials/reference-updated` to re-register when token presence changes.
- **Test route** — `apply` injects `connection` and registers `POST /api/dsh-siyuan-connector/test` through `ctx.connection.fetch.register`. The route is available only to the authenticated owner. With a blank draft token, it reuses a stored token only when the endpoint is unchanged and probes without `Authorization` when no token is stored; `removeToken: true` skips the stored token. It probes SiYuan through the official MCP stack (`ctx.mcpClientHost.validate` + `probe`, 15-second timeout) and returns a version/tool count or a coded error; the stored token never leaves the Host.
- **Browser half** — declared in `package.json` under `dsh.client` (`platform: "web"`, `inject` lists the client packages it uses, `external` lists `@deepseek-ai/dsh-client-ui-primitives/client` beyond the baseline table) and exported as `./client` with official-style `{ types, default }` conditions. It registers the `plugins.bundle.config` slot keyed by the bundle package name `dsh-siyuan-connector` and adds the `siyuanConnection` locale namespace in eight languages.
- **Settings and UI** — URL and tool loading go through `ctx.configForms.get('siyuan')` (`mutate` on the volatile fields), and the token goes through `ctx.remote.credentials` (`describe`, `set`, `unset` on `SIYUAN_API_TOKEN`). Saves are atomic: config is written first and rolled back if the token write is refused, so settings never end up half-applied. The card uses DSH's shared primitives (`Button`, `Input`, `SegmentedControl`, `Checkbox`, `Tag`, icons) plus a small token-based stylesheet scoped under `.syd-root`, so it follows light and dark themes.
- **Scope and dependencies** — **Connectors → Official connectors** is a fixed list of seven `@deepseek-ai/dsh-*` packages that third-party plugins cannot join, so this plugin does not appear there or under **Connectors → Custom MCP servers** (which lists only `@deepseek-ai/dsh-mcp-manager/server` rows). SiYuan MCP uses API tokens and has no OAuth, so the plugin does not register an account block with `ctx.mcpAccounts`. Runtime dependencies are `@deepseek-ai/schemastery`; the other `@deepseek-ai/dsh-*` packages ship with DSH and are declared as peer dependencies.

## Model experience

- While the plugin row is loaded, the system prompt gains a `siyuan` section:

  ```
  Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP. If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.
  ```

- With `toolLoading: on-demand`, a catalog of SiYuan's tools enters the system prompt and each agent loads the tools it needs; with `eager`, all `mcp__siyuan__*` tools are listed directly.
- With no token stored, the plugin registers the `siyuan` server without an `Authorization` header and connects to a SiYuan workspace with authentication disabled. Saving a token re-registers it with the credential template, and removing the token returns to the unauthenticated connection.

## Known limitations

- No OAuth account section: SiYuan uses API tokens only. Connection status appears in the settings card (`Token configured` / `No token (optional)`) and in the MCP server status, not in a `ctx.mcpAccounts` block.
- The token is optional: leave it blank when SiYuan has no API token configured. If SiYuan requires authentication and no matching token is configured, the connection is refused and the settings page prompts you to check the token.
- Tool selection is controlled in SiYuan's own MCP exposure settings; the plugin does not offer per-tool toggles.

## Credits

Derived from [siyuan-note/siyuan-dsh-plugin](https://github.com/siyuan-note/siyuan-dsh-plugin) v0.3.0 (upstream commit c59488f), ported to DeepSeek Harness `0.3.0-rc.3`. Maintained at [svchord/dsh-siyuan-connector](https://github.com/svchord/dsh-siyuan-connector) at version `0.6.1`.

- **0.5.2** — API token is now optional: without a stored token the MCP server registers with no `Authorization` header, connection tests accept an empty token, and testing works while **Remove token on save** is ticked; added tests for the no-token path and token presence toggling.
- **0.5.1** — build moved from the esbuild script to `tsdown` (Rolldown), matching official DSH packages; output paths, formats, and runtime behavior are unchanged.
- **0.5.0** — rewritten in TypeScript (`src/**/*.ts(x)`, built to `lib/`); added the browser settings page using DSH primitives (MCP URL, API token stored in DSH credentials as `SIYUAN_API_TOKEN`, tool loading, Test connection), volatile `url`/`toolLoading` config, the authenticated Host test route, and eight interface languages.
- **0.4.0** — changed from a configuration-only bundle (an `@deepseek-ai/dsh-mcp-manager/server` row) to a Host plugin shaped like official MCP connectors: its own plugin row, `ctx.mcpManager.register`, system-prompt guidance, `Config` defaulting to `on-demand`, eight locales, and a `docs/DETAIL` preview.
- **0.3.0-port.3 and earlier** — a pure connector bundle inserting only the `mcp-server-siyuan-plugin` row.