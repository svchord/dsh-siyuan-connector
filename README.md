---
description: "Connects SiYuan's built-in MCP server through the shared MCP manager and adds a connection settings page to use SiYuan notes and workspaces in conversations."
kind: "package-bundle"
---

# dsh-siyuan-connector

[简体中文](README.zh-CN.md) | English

## Overview

The SiYuan plugin registers SiYuan's built-in streamable HTTP MCP server (default `http://127.0.0.1:6806/mcp`) with the shared MCP manager, tells the model that `mcp__siyuan__*` tools come from the SiYuan plugin, and adds a connection settings card to the plugin's page in **Plugins**. The manager owns the live connection and tool loading; the settings card edits the endpoint and loading mode and stores the API token in DSH's credential store.

## Use this package

### Install into a profile

In **Plugins → Add plugin**, enter the absolute path of this directory (for example `D:\Code\dsh-siyuan-plugin`), or use the CLI:

```sh
dsh plugin --profile desktop add D:\Code\dsh-siyuan-plugin
```

Once enabled, **SiYuan** appears under **Plugins → Installed**. Open it to reach the **SiYuan connection** card.

### Settings page

The card on the plugin's page edits the live connection without restarting DSH:

| Setting | Meaning |
|---|---|
| **MCP URL** | SiYuan MCP endpoint. HTTPS anywhere, or plain HTTP on a loopback host (`localhost`, `127.0.0.1`, `[::1]`), path ending in `/mcp`, no credentials, query, or fragment. Defaults to `http://127.0.0.1:6806/mcp`. |
| **SiYuan API token** | Optional and write-only; stored in DSH's credential store under the reference `SIYUAN_API_TOKEN`. Find it in SiYuan under **Settings → Authentication**; leave it blank when SiYuan has no API token set (no `Authorization` header is sent). Leave blank to keep a saved token; tick **Remove token on save** to delete it. Changing the URL requires a new token (or removing the saved one). |
| **Tool loading** | `on-demand` (default) keeps SiYuan's tools out of each agent's tool list until the agent loads them; `eager` lists all of them in the system prompt. |
| **Test connection** | Probes the staged URL and token through the Host plugin and reports the SiYuan version or an actionable error. |

**Save** writes the URL and tool loading to this plugin entry's volatile config (persisted in the profile's `cordis.patch.yml` by Settings) and the token to the credential store. The MCP manager picks up both immediately: volatile config edits and adding or removing the token re-register the server, while rotating an existing token refreshes its `Authorization: Token …` header through the manager's credential template.

### Configuration file

The settings page is the normal way to configure the plugin. To pin values in the profile's `cordis.patch.yml` (or supply them through a deployment overlay), override the `id: siyuan` row:

```yaml
- id: siyuan
  config:
    url: http://127.0.0.1:6806/mcp
    toolLoading: on-demand
```

The API token is never stored in the config file: when a token is stored, the Host plugin registers `Authorization: Token ${credential:SIYUAN_API_TOKEN}`, resolved by the MCP manager from the DSH credentials store (set it from the settings page, or let a DSH credential environment fallback supply `SIYUAN_API_TOKEN`); without one, the server is registered with no `Authorization` header and connects to a SiYuan workspace that has authentication off.

To expose only some tools, select them in SiYuan's own **Settings → Capabilities → MCP exposure**; the connector follows the tool list SiYuan exposes.

## Development

Requires Node.js 22+ and pnpm.

```sh
pnpm install
pnpm check        # typecheck both halves, build, run node --test
pnpm build        # only rebuild lib/
pnpm typecheck    # tsc -p tsconfig.json && tsc -p tsconfig.client.json
```

- Source is TypeScript: the Host half lives in `src/index.ts`, `src/siyuan.ts`, and `src/settings-route.ts`; the browser half lives in `src/client/` (`index.tsx`, `SettingsCard.tsx`, `controller.ts`, `locales.ts`, `styles.ts`).
- `pnpm build` runs `tsdown` (configured in `tsdown.config.ts`, the same build tool the official DSH packages use): the Host is bundled to `lib/index.js` (Node ESM, `@deepseek-ai/schemastery` and `@modelcontextprotocol/client` external); the browser half is bundled to `lib/client.js` (CJS) and wrapped through banner/footer in the `window.__ModuleLoader__.load` envelope with `react`, `react/jsx-runtime`, and `@deepseek-ai/dsh-client-ui-primitives` left for DSH's shared module table.

## Release process

The repository uses Conventional Commits + release-please for versions and changelog (ported from `vite-plugin-siyuan`):

- **Local checks**: Husky's `commit-msg` hook runs commitlint on each commit message, and `pre-push` re-checks the commits added by the push. Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`.
- **CI** (`.github/workflows/ci.yml`): on pushes to `main` and pull requests, runs Node 22/24/26 on Ubuntu and Windows: `pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm run build`.
- **PR title** (`.github/workflows/pr-title.yml`): pull request titles must follow Conventional Commits, because release-please derives version bumps from the squashed PR title.
- **Release** (`.github/workflows/release-please.yml`): pushes to `main` let release-please open/update a Release PR that bumps `package.json`, `CHANGELOG.md`, and `.release-please-manifest.json`. Merging it creates the `vX.Y.Z` tag and GitHub Release, re-runs `pnpm run check`, and runs `pnpm stage publish --access public --no-git-checks` (`prepack` builds automatically).
- **Versioning**: `bump-minor-pre-major: true` — while on 0.x, `feat` bumps minor, `fix` bumps patch, and breaking changes (`!` or `BREAKING CHANGE`) bump minor.
- **npm staged publish**: uses OIDC trusted publishing. Configure this repository's workflow as a trusted publisher for the npm package and enable only "npm stage publish"; a maintainer approves the staged version on npmjs.com with WebAuthn before it goes live. If OIDC returns 404, follow the workflow comment to fall back to a granular `NPM_TOKEN`.

## Understand the implementation

- **Host half** — same shape as the official MCP connectors (Notion, Linear, Tencent Docs): `cordis.patch.yml` inserts one row for the plugin itself (`id: siyuan`, `name: dsh-siyuan-connector`), and `src/index.ts` exports `name`, `inject`, `Config`, and `apply`. `apply` calls `ctx.mcpManager.register('siyuan', { transport: 'streamable-http', url, headers, toolLoading })` and `ctx.systemPrompt.section` for the model guidance; both are withdrawn when the plugin unloads. `Config.url` and `Config.toolLoading` are volatile fields, so Settings exposes the `siyuan` namespace and edits trigger `loader/volatile-update`, which re-registers the server with the new values. `inject` also includes `credentials`: the plugin checks `ctx.credentials.resolve(SIYUAN_API_TOKEN)` and registers `Authorization: Token ${credential:SIYUAN_API_TOKEN}` when a token is stored or `headers: {}` when none is; it listens to `credentials/reference-updated` and re-registers when token presence changes.
- **Test route** — `apply` injects `connection` and `credentials` and registers `POST /api/dsh-siyuan-connector/test` through `ctx.connection.fetch.register`. The route is reachable only by the authenticated owner; with a blank draft token it reuses a stored token only when the endpoint is unchanged, and probes without `Authorization` when no token is stored; `removeToken: true` skips the stored token. It probes SiYuan with `@modelcontextprotocol/client` (15 s timeout, no redirects) and returns a version/tool-count or a coded error; the stored token never leaves the Host.
- **Browser half** — declared in `package.json` under `dsh.client` (`platform: "web"`, `inject` lists the client packages it rides on, `external` lists `@deepseek-ai/dsh-client-ui-primitives` beyond the baseline table) and exported as `./client`. It registers the `plugins.bundle.config` slot keyed by the bundle package name `dsh-siyuan-connector`, with the `siyuanConnection` locale namespace in eight languages (`zh`, `en`, `ja`, `es`, `fr`, `de`, `ru`, `pt`).
- **Settings mechanics** — URL and tool loading go through `ctx.configForms.get('siyuan')` (`mutate` on the volatile fields), and the token goes through `ctx.remote.credentials` (`describe`, `set`, `unset` on `SIYUAN_API_TOKEN`). The UI uses DSH's shared primitives (`Button`, `Input`, `SegmentedControl`, `Checkbox`, `Tag`, icons) plus a small token-based stylesheet scoped under `.syd-root`, so it follows light/dark themes.
- The **Connectors → Official connectors** section is a fixed list of seven `@deepseek-ai/dsh-*` packages that third-party plugins cannot join; as its own row, this plugin also does not appear under **Connectors → Custom MCP servers** (that section lists only `@deepseek-ai/dsh-mcp-manager/server` rows).
- SiYuan MCP authenticates with an API token and has no OAuth, so the plugin does not register a Plugins-page account with `ctx.mcpAccounts`.
- Runtime dependencies are `@deepseek-ai/schemastery` (Config schema and volatile fields) and `@modelcontextprotocol/client` (connection probe), installed in the plugin's own `node_modules`; the other `@deepseek-ai/dsh-*` packages ship with DSH and are not declared as dependencies.

## Model experience

- While the row is loaded, the system prompt gains a `siyuan` section:

  ```
  Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP. If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.
  ```

- With `toolLoading: on-demand`, a catalog of SiYuan's tools enters the system prompt and each agent loads the tools it needs; with `eager`, all `mcp__siyuan__*` tools are listed directly.
- With no token stored, the plugin registers the `siyuan` server with no `Authorization` header and connects directly to a SiYuan workspace with authentication disabled; saving a token re-registers it with the credential template, and removing the token returns to the unauthenticated connection.

## Known limitations

- No OAuth account section: SiYuan uses API tokens only; connection status lives in the settings card (`Token configured` / `No token (optional)`) and in the MCP server status, not in a `ctx.mcpAccounts` block.
- The token is optional: leave it blank when SiYuan has no API token configured; if SiYuan requires authentication and no matching token is configured, the connection is refused and the settings page asks you to check the token.
- Tool selection is controlled in SiYuan's own MCP exposure settings, not per-tool in the plugin.

## Port notes

Derived from [siyuan-note/siyuan-dsh-plugin](https://github.com/siyuan-note/siyuan-dsh-plugin) v0.3.0 (upstream commit c59488f), ported locally to DeepSeek Harness `0.3.0-rc.3`, now version `0.5.2`.

- 0.5.2: the API token is now optional — without a stored token the MCP server registers with no `Authorization` header, connection tests accept an empty token, and testing works while **Remove token on save** is ticked; added tests for the no-token path and token presence toggling.
- 0.5.1: build moved from the esbuild script to `tsdown` (Rolldown), matching the build tool used by the official DSH packages; output paths, formats, and runtime behavior are unchanged.
- 0.5.0: rewritten in TypeScript (`src/**/*.ts(x)`, built to `lib/`); added the browser settings page using DSH primitives (MCP URL, API token stored in DSH credentials as `SIYUAN_API_TOKEN`, tool loading, Test connection), volatile `url`/`toolLoading` config, the authenticated Host test route, and eight interface languages.
- 0.4.0: changed from a configuration-only bundle (an `@deepseek-ai/dsh-mcp-manager/server` row) to a Host plugin shaped like the official MCP connectors: its own plugin row, `ctx.mcpManager.register`, system-prompt guidance, `Config` defaulting to `on-demand`, eight locales, and a `docs/DETAIL` preview.
- 0.3.0-port.3 and earlier: a pure connector bundle inserting only the `mcp-server-siyuan-plugin` row.