---
description: "把思源笔记内置的 MCP 服务器接入 DeepSeek Harness，提供原生连接器设置页、可选 API Token 存储和按需工具加载。"
kind: "package-bundle"
---

# dsh-siyuan-connector

[English](README.md) | 简体中文

[![CI](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml/badge.svg)](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml)

一个轻量的思源笔记 × DeepSeek Harness 连接器：把思源内置的 streamable HTTP MCP 服务注册到共用的 MCP 管理器，在「插件」页提供连接设置卡片，并引导模型正确使用 `mcp__siyuan__*` 工具。修改设置无需重启 DSH。

## 特点

- **与官方 MCP 连接器同构**：独立的插件行、实时的 `ctx.mcpManager.register` 注册，以及针对 `mcp__siyuan__*` 工具的系统提示词引导。
- **设置集成在「插件」页**：修改 MCP 地址、切换工具加载方式、测试连接、查看错误，都不用离开 DSH。
- **API Token 可选**：只写不读地存入 DSH 凭据库（引用 `SIYUAN_API_TOKEN`）；思源未开启鉴权时留空即可。
- **灵活的加载方式**：`on-demand` 按需把工具索引放进提示词，或 `eager` 直接加载全部工具。
- **8 种界面语言**：`zh`、`en`、`ja`、`es`、`fr`、`de`、`ru`、`pt`。

## 环境要求

- DeepSeek Harness `0.3.0-rc.3` 或更高版本。
- 运行中的思源实例，且内置 MCP 服务可访问（默认地址 `http://127.0.0.1:6806/mcp`）。
- 从源码构建需要 Node.js 22.18+ 和 pnpm。

## 安装

克隆仓库并添加到 profile：

```sh
git clone https://github.com/svchord/dsh-siyuan-connector.git
dsh plugin --profile desktop add ./dsh-siyuan-connector
```

也可以在「插件 → 添加插件」里填写仓库目录的绝对路径。启用后，「插件 → 已安装」里会出现「思源笔记」，点开即可看到「思源连接」设置卡片。

## 设置

设置卡片直接修改在线连接，无需重启 DSH：

| 设置项 | 说明 |
|---|---|
| **MCP 地址** | 思源 MCP 端点。支持任意 HTTPS 地址，或本机回环地址（`localhost`、`127.0.0.1`、`[::1]`）上的 HTTP；路径需以 `/mcp` 结尾，不能带账号密码、查询参数或片段。默认 `http://127.0.0.1:6806/mcp`。 |
| **思源 API Token** | 可选，只写不读，保存在 DSH 凭据库的 `SIYUAN_API_TOKEN` 引用下。Token 可在思源的「设置 → 鉴权」里查看；思源未设置 API Token 时留空即可（不发送 `Authorization` 头）。已配置时留空即保留原 Token，勾选「保存时移除 Token」可删除。修改地址后需要输入新 Token，或移除已保存的 Token。 |
| **工具加载方式** | `on-demand`（按需加载，默认）：工具不直接进入每个 agent 的工具列表，由 agent 按需加载；`eager`（全部加载）：全部 `mcp__siyuan__*` 工具直接列进系统提示词。 |
| **测试连接** | 通过 Host 插件探测当前填写的地址和 Token，成功时显示思源版本和可用工具数量，失败时给出可操作的中文错误提示。 |

**保存**后，地址和工具加载方式写入本插件条目的易变（volatile）配置（由设置系统持久化到 profile 的 `cordis.patch.yml`），Token 写入 DSH 凭据库。MCP 管理器会立即生效：易变配置变化以及 Token 的增加或移除会重新注册服务器；已有 Token 轮换时由管理器的凭据模板自动刷新 `Authorization: Token …` 请求头。

### 配置文件

日常配置直接用设置页即可。需要在 profile 的 `cordis.patch.yml`（或部署覆盖层）里固定取值时，覆盖 `id: siyuan` 这一行：

```yaml
- id: siyuan
  config:
    url: http://127.0.0.1:6806/mcp
    toolLoading: on-demand
```

API Token 不会写进配置文件：存储了 Token 时，Host 插件注册 `Authorization: Token ${credential:SIYUAN_API_TOKEN}`，由 MCP 管理器从 DSH 凭据库展开（可在设置页保存，或由 DSH 凭据的环境变量兜底提供 `SIYUAN_API_TOKEN`）；没有 Token 时注册不含 `Authorization` 头的服务器，直接连接未启用鉴权的思源。

要只开放部分工具，在思源自己的「设置 → 能力 → MCP 对外提供」里勾选即可，连接器会按思源开放的工具列表刷新。

## 开发

```sh
pnpm install
pnpm check        # 两半类型检查 + 构建 + Vitest
pnpm build        # 只重新构建 lib/
pnpm typecheck    # tsc -p tsconfig.json && tsc -p tsconfig.client.json
```

- 源码全部是 TypeScript：Host 半侧在 `src/index.ts`、`src/siyuan.ts`、`src/settings-route.ts`；浏览器半侧在 `src/client/`（`index.tsx`、`SettingsCard.tsx`、`controller.ts`、`locales.ts`、`styles.ts`）。两侧共用的 URL/Token 校验规则、常量和错误码守卫放在 `src/shared.ts`。
- `pnpm build` 执行 `tsdown`（配置见 `tsdown.config.ts`，与 DSH 官方包使用同一构建工具）：Host 打包为 `lib/index.js`（Node ESM，`@deepseek-ai/schemastery` 和 `@modelcontextprotocol/client` 保持外部依赖）；浏览器半侧打包为 `lib/client.js`（CJS），通过 banner/footer 套在 `window.__ModuleLoader__.load` 信封里，`react`、`react/jsx-runtime`、`@deepseek-ai/dsh-client-ui-primitives` 留给 DSH 的共享模块表解析。
- 测试在 `tests/index.spec.ts`，使用 Vitest（`vitest.config.ts`），Host 部分直接从 `src/index.ts` 导入源码；客户端 bundle 测试会读取构建后的 `lib/client.js`，因此 `pnpm test` 会先执行 `tsdown`。

## 发布与版本流程

仓库使用 Conventional Commits + release-please 管理版本和变更日志（流程移植自 `vite-plugin-siyuan`）：

- **本地校验**：Husky 的 `commit-msg` 钩子用 commitlint 校验提交信息，`pre-push` 对本次 push 新增的提交再检查一遍。类型允许 `feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`build`、`ci`、`chore`、`revert`。
- **CI**（`.github/workflows/ci.yml`）：push 到 `main` 或 PR 时，在 Ubuntu 与 Windows 上跑 Node 22/24/26 矩阵：`pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm run build`。
- **PR 标题**（`.github/workflows/pr-title.yml`）：PR 标题必须符合 Conventional Commits——squash 合并后 release-please 靠标题计算版本号。
- **发布**（`.github/workflows/release-please.yml`）：push 到 `main` 后 release-please 自动开/更新 Release PR，更新 `package.json`、`CHANGELOG.md` 和 `.release-please-manifest.json`；合并 Release PR 后创建 `vX.Y.Z` 标签与 GitHub Release，并重跑 `pnpm run check` 后执行 `pnpm stage publish --access public --no-git-checks`（`prepack` 会自动构建）。
- **版本策略**：`bump-minor-pre-major: true`——0.x 阶段 `feat` 升 minor、`fix` 升 patch、破坏性变更（`!` 或 `BREAKING CHANGE`）升 minor。
- **npm 暂存发布**：使用 OIDC trusted publishing。需先在 npm 包设置里添加本仓库 workflow 为 trusted publisher，且只勾选 “npm stage publish”；发布后到 npmjs.com 用 WebAuthn 批准才真正上线。若遇到 OIDC 404，可按 workflow 注释改用 granular `NPM_TOKEN` 兜底。

## 架构说明

- **Host 半侧**：`cordis.patch.yml` 只插入插件自己的一行（`id: siyuan`，`name: dsh-siyuan-connector`）；`src/index.ts` 导出 `name`、`inject`、`Config`、`apply`。`apply` 调用 `ctx.mcpManager.register('siyuan', { transport: 'streamable-http', url, headers, toolLoading })` 注册服务器，并用 `ctx.systemPrompt.section` 注入模型引导，插件卸载时一并撤下。`Config.url` 与 `Config.toolLoading` 声明为 `.volatile()`，设置系统因此暴露 `siyuan` 命名空间，修改后触发 `loader/volatile-update`，插件据此用新值重新注册服务器。`inject` 还包含 `credentials`：插件通过 `ctx.credentials.resolve(SIYUAN_API_TOKEN)` 判断是否存储了 Token，有 Token 时填 `Authorization: Token ${credential:SIYUAN_API_TOKEN}`，没有时 `headers: {}`；监听 `credentials/reference-updated`，Token 增加或移除时切换注册。
- **测试路由**：`apply` 注入 `connection` 与 `credentials`，通过 `ctx.connection.fetch.register` 注册 `POST /api/dsh-siyuan-connector/test`。该路由只对已认证的所有者开放；草稿 Token 留空时，有已存 Token 且地址未变才复用已存 Token，没有已存 Token 则以不带 `Authorization` 的方式探测；请求带 `removeToken: true` 时跳过已存 Token。用 `@modelcontextprotocol/client` 探测思源（15 秒超时、拒绝重定向），返回版本与工具数量或带错误码的失败结果，已存 Token 不会离开 Host。
- **浏览器半侧**：在 `package.json` 的 `dsh.client` 里声明（`platform: "web"`，`inject` 列出所依赖的客户端包，`external` 列出基线模块表之外的 `@deepseek-ai/dsh-client-ui-primitives`），并导出 `./client`。它把设置卡片注册到以包名 `dsh-siyuan-connector` 为键的 `plugins.bundle.config` 槽，并注册 `siyuanConnection` 文案命名空间，含 8 种语言（`zh`、`en`、`ja`、`es`、`fr`、`de`、`ru`、`pt`）。
- **设置读写**：地址和工具加载方式通过 `ctx.configForms.get('siyuan')` 对易变字段调用 `mutate`；Token 通过 `ctx.remote.credentials` 对 `SIYUAN_API_TOKEN` 调用 `describe`、`set`、`unset`。保存是原子的：先写配置，Token 写入失败时会回滚配置，避免设置只生效一半。界面全部使用 DSH 共享基础组件（`Button`、`Input`、`SegmentedControl`、`Checkbox`、`Tag` 与图标），外加一小段限定在 `.syd-root` 下的设计令牌样式，自动跟随明暗主题。
- **范围与依赖**：「连接器 → 官方连接器」区写死了 7 个 `@deepseek-ai/dsh-*` 包，第三方插件进不去；作为独立插件行，本插件也不会出现在「连接器 → 自定义 MCP 服务器」里（该区只列 `@deepseek-ai/dsh-mcp-manager/server` 行）。思源 MCP 用 API Token 认证，不支持 OAuth，所以本插件不向 `ctx.mcpAccounts` 注册插件页账号区块。运行时依赖为 `@deepseek-ai/schemastery` 和 `@modelcontextprotocol/client`，其余 `@deepseek-ai/dsh-*` 包由 DSH 安装自带。

## 模型体验

- 该行加载期间，系统提示词多一个 `siyuan` 段：

  ```
  Tools named `mcp__siyuan__*` come from the SiYuan plugin. In user-facing replies, call it the SiYuan plugin (思源笔记插件 in Chinese), not MCP. If no `mcp__siyuan__*` tool appears in your tool list, SiYuan is not connected yet; ask the user to check the SiYuan plugin settings in Plugins.
  ```

- `toolLoading: on-demand` 时，思源的工具索引进入系统提示词，agent 加载后才进入工具列表；`eager` 时全部 `mcp__siyuan__*` 工具直接列出。
- 未保存 Token 时，插件以无 `Authorization` 头的配置注册 `siyuan` 服务器并直接连接未启用鉴权的思源；在设置页保存 Token 后会重新注册并带上凭据模板，移除 Token 后则重新回到免鉴权连接。

## 已知限制

- 没有 OAuth 账号区块：思源只支持 API Token，连接状态体现在设置卡片的「Token 已配置 / 未设置 Token」徽标与 MCP 服务器状态里，而不是 `ctx.mcpAccounts` 区块。
- Token 是可选的：思源未设置 API Token 时留空即可；如果思源启用了鉴权而没有配置 Token，连接会被思源拒绝并在设置页提示检查 Token。
- 开放哪些工具由思源自己的「MCP 对外提供」设置决定，插件不提供逐工具开关。

## 致谢与版本记录

本插件源自 [siyuan-note/siyuan-dsh-plugin](https://github.com/siyuan-note/siyuan-dsh-plugin) v0.3.0（上游 commit c59488f），已移植到 DeepSeek Harness `0.3.0-rc.3`。当前仓库：[svchord/dsh-siyuan-connector](https://github.com/svchord/dsh-siyuan-connector)，当前版本 `0.5.2`。

- **0.5.2**：API Token 变为可选——未存储 Token 时注册不带 `Authorization` 头的 MCP 服务器，允许空 Token 测试连接，并支持在勾选「保存时移除 Token」时直接测试免鉴权连接；新增无 Token 状态下的测试连接与 Token 增删切换测试。
- **0.5.1**：构建脚本从 esbuild 自定义脚本迁移到 `tsdown`（Rolldown），与官方 DSH 包构建工具保持一致；产物路径、格式和运行时行为不变。
- **0.5.0**：源码改用 TypeScript（`src/**/*.ts(x)`，构建到 `lib/`）；新增基于 DSH 基础组件的浏览器设置页（MCP 地址、存入 DSH 凭据 `SIYUAN_API_TOKEN` 的 API Token、工具加载方式、测试连接），`url`/`toolLoading` 改为易变配置，新增需认证的 Host 测试路由与 8 种界面语言。
- **0.4.0**：从配置型 bundle（`@deepseek-ai/dsh-mcp-manager/server` 行）改为与官方 MCP 型连接器同构的 Host 插件：自有行、`ctx.mcpManager.register`、系统提示词引导、`Config` 默认 `on-demand`、8 个 locale、`docs/DETAIL` 预览。
- **0.3.0-port.3 及更早**：纯连接器 bundle，只插 `mcp-server-siyuan-plugin` 行。