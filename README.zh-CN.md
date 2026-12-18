---
description: "把思源笔记内置的 MCP 服务器接入 DeepSeek Harness，提供原生连接器设置页、可选 API Token 存储和按需工具加载。"
kind: "package-bundle"
---

# dsh-siyuan-connector

[English](README.md) | 简体中文

[![CI](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml/badge.svg)](https://github.com/svchord/dsh-siyuan-connector/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-siyuan-connector.svg)](https://www.npmjs.com/package/dsh-siyuan-connector)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

把 [思源笔记](https://github.com/siyuan-note/siyuan)内置的 streamable HTTP MCP 服务接入 DeepSeek Harness。插件会把思源注册到 DSH 共用的 MCP 管理器，在「插件」页提供连接设置卡片，并引导模型正确使用 `mcp__siyuan__*` 工具。修改设置立即生效，无需重启 DSH。

![思源连接器设置](docs/preview.svg)

## 安装

需要 DeepSeek Harness `^0.3.0-rc.3`，以及运行中的思源实例（默认 MCP 地址为 `http://127.0.0.1:6806/mcp`）。

推荐从 npm 安装：

```sh
# DSH 桌面端
dsh plugin --profile desktop add dsh-siyuan-connector

# DSH Web
dsh plugin --profile web add dsh-siyuan-connector
```

如果使用其他 profile，把 `desktop` 或 `web` 换成自己的 profile 名即可。也可以在 DSH 中打开 **插件 → 添加插件**，输入 `dsh-siyuan-connector` 安装。

启用后，打开 **插件 → 已安装 → 思源笔记**，即可看到 **思源连接** 设置卡片。

<details>
<summary>从源码安装</summary>

需要 Node.js 22.18+ 和 pnpm。

```sh
git clone https://github.com/svchord/dsh-siyuan-connector.git
cd dsh-siyuan-connector
pnpm install
pnpm build
dsh plugin --profile desktop add .
```

</details>

## 功能

- **原生连接器行为**：独立的插件行、实时调用 `ctx.mcpManager.register`，并为 `mcp__siyuan__*` 工具注入模型引导。
- **设置集成在 DSH 内**：在「插件」页修改 MCP 地址、切换工具加载方式、测试连接和查看错误。
- **可选 API Token**：只写不读地存入 DSH 凭据库，引用名为 `SIYUAN_API_TOKEN`；思源未开启鉴权时留空即可。
- **灵活的工具加载**：`on-demand`（默认）先向模型提供工具索引，由 agent 按需加载；`eager` 直接加载全部工具。
- **开发工具 MCP**：设置卡片内的「开发工具」tab 可启用并注册 `siyuan-devtools`（stdio MCP），默认按需加载，同样通过 `ctx.mcpManager.register` 管理，并可单独测试连接。
- **8 种界面语言**：`zh`、`en`、`ja`、`es`、`fr`、`de`、`ru`、`pt`。

## 设置

| 设置项 | 说明 |
|---|---|
| **启用思源 MCP** | 是否注册内置的思源 MCP 服务器（`streamable-http`）。默认开启。 |
| **MCP 地址** | 思源 MCP 端点。支持任意 HTTPS 地址，或本机回环地址（`localhost`、`127.0.0.1`、`[::1]`）上的 HTTP；路径必须以 `/mcp` 结尾，不能带账号密码、查询参数或片段。默认：`http://127.0.0.1:6806/mcp`。 |
| **思源 API Token** | 可选且只写不读，保存在 DSH 凭据库的 `SIYUAN_API_TOKEN` 引用下。可在思源的 **设置 → 鉴权** 中查看。留空会保留已有 Token；勾选 **保存时移除 Token** 可删除。修改地址后需要输入新 Token 或移除已保存的 Token。 |
| **工具加载方式** | `on-demand` 先提供思源工具索引，由 agent 按需加载；`eager` 将全部 `mcp__siyuan__*` 工具直接加入提示词。 |
| **测试连接** | 由 Host 插件探测当前填写的地址和 Token，成功时返回思源版本与可用工具数量，失败时给出可操作的错误提示。 |
| **开发工具 → 启用开发工具 MCP** | 是否把 `siyuan-devtools`（stdio MCP）一并注册为 `mcp__siyuan-devtools__*`。默认开启。 |
| **开发工具 → 工具加载方式** | 控制开发工具 MCP 的加载方式，默认 `on-demand`。 |
| **开发工具 → 开发工具入口** | 可选。指向 `siyuan-devtools-mcp.js` 的绝对路径；留空时直接使用随插件安装的 `siyuan-devtools` 包，不会回退 `npx`。 |
| **开发工具 → 测试连接** | 由 Host 插件使用当前填写的入口（留空则按回退顺序解析）执行 `siyuan-devtools` 的 MCP 握手和工具发现，不拉起思源客户端；成功时返回版本和工具数量，失败时显示可复制的诊断日志。 |

两个 tab 各自维护独立的草稿、测试连接、保存、放弃修改和错误提示；在某个 tab 保存或测试只校验并写入该 tab 的配置，不会触发另一个 tab 的校验或错误。点击 **保存** 后，配置写入插件条目的易变配置（由设置系统持久化到 profile 的 `cordis.patch.yml`），连接 tab 的 Token 写入 DSH 凭据库。MCP 管理器会立即生效：新增、移除 Token 或地址变化会重新注册服务器；轮换已有 Token 时会自动刷新 `Authorization` 请求头，无需重启。

### 配置文件

日常修改直接使用设置页即可。需要在 profile 的 `cordis.patch.yml`（或部署覆盖层）中固定取值时，覆盖 `id: siyuan` 这一行：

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

API Token 不会写入配置文件。存储了 Token 时，Host 注册 `Authorization: Token ${credential:SIYUAN_API_TOKEN}`，由 MCP 管理器从 DSH 凭据库展开（也支持 `SIYUAN_API_TOKEN` 环境变量兜底）；没有 Token 时，注册不带 `Authorization` 头的服务器，用于连接未启用鉴权的思源。

要只开放部分工具，在思源的 **设置 → 能力 → MCP 对外提供** 中勾选即可，连接器会跟随思源实际提供的工具列表。

## 说明与限制

- 思源 MCP 使用 API Token 而非 OAuth，因此没有 OAuth 账号区块；连接状态显示在设置卡片和 MCP 服务器状态中。
- 开放哪些工具由思源自身设置决定，插件不提供逐工具开关。
- 本插件显示为 **插件 → 已安装** 下的独立插件行，不会出现在 DSH 固定的官方连接器列表或自定义 MCP 服务器列表中。

## 开发

```sh
pnpm install
pnpm check        # 类型检查、构建、声明生成和 Vitest
pnpm run lint     # oxlint
pnpm run lint:pack
pnpm run check:pack
pnpm run smoke:dsh
pnpm build        # 只重新构建 lib/ 与声明
pnpm typecheck    # tsc -p tsconfig.json && tsc -p tsconfig.client.json
```

- Host 代码在 `src/index.ts`、`src/siyuan.ts`、`src/settings-route.ts`；浏览器界面在 `src/client/`；共享的 URL 与 Token 规则在 `src/shared.ts`。
- `pnpm build` 使用 tsdown 将 Host 打包为 `lib/index.js`（Node ESM，官方 `@deepseek-ai/*` 包保持外部依赖），将浏览器半侧打包为 `lib/client.js`（CJS，套在 DSH 的 `window.__ModuleLoader__.load` 信封中），再由 `tsc` 生成声明文件。
- 测试位于 `tests/index.spec.ts` 和 `tests/plugin.spec.ts`，使用 Vitest，覆盖插件逻辑、真实 Cordis Context 挂载/卸载生命周期以及构建后的客户端 bundle。

<details>
<summary>实现细节</summary>

- `cordis.patch.yml` 插入一行（`id: siyuan`、`name: dsh-siyuan-connector`）；`src/index.ts` 导出 `name`、`inject`、`Config` 和 `apply`，注册 streamable HTTP MCP 服务器，并通过 `ctx.systemPrompt.section` 添加模型引导，卸载时一并撤下。
- `Config.enabled`、`Config.url`、`Config.toolLoading` 以及开发工具相关字段都是易变字段，修改后触发易变配置更新并重新注册（关闭时移除）对应服务器。开发工具入口由 `src/devtools.ts` 解析，默认优先 `devtoolsEntry`，其次环境变量 `SIYUAN_DEVTOOLS_MCP_ENTRY`，最后使用随插件安装的 `siyuan-devtools` 包。
- 需认证的测试路由 `POST /api/dsh-siyuan-connector/test` 通过 DSH 官方 MCP 客户端栈探测思源（15 秒超时、不跟随重定向），返回版本与工具数量或带错误码的结果；已存 Token 不会离开 Host。
- 浏览器半侧注册 `plugins.bundle.config` 槽位和 `siyuanConnection` 多语言命名空间。保存设置是原子的：先写配置，Token 写入失败时回滚配置。
- 运行时依赖为 `@deepseek-ai/schemastery`；其他 `@deepseek-ai/dsh-*` 包由 DSH 自带，声明为 peer dependencies。

</details>

<details>
<summary>发布流程</summary>

- **本地校验**：Husky 在提交时运行 commitlint，在 push 时检查新增提交。允许类型：`feat`、`fix`、`perf`、`refactor`、`docs`、`test`、`build`、`ci`、`chore`、`revert`。
- **CI**：Ubuntu/Windows 的 Node 22/24/26 矩阵运行 `pnpm run check` 与 `pnpm run build`；独立的 package job 还会检查空白字符、lint、`publint`、发布包文件清单，以及在隔离 DSH profile 中真实安装插件的冒烟测试。
- **发布**：release-please 管理版本号和变更日志。合并 Release PR 后会创建 `vX.Y.Z` tag 和 GitHub Release，重跑校验，再执行 `pnpm stage publish --access public --no-git-checks`，最后由维护者在 npmjs.com 确认暂存版本。
- **版本规则**：0.x 阶段 `feat` 升级 minor，`fix` 升级 patch，破坏性变更升级 minor。

</details>

## 致谢

本插件源自 [siyuan-note/siyuan-dsh-plugin](https://github.com/siyuan-note/siyuan-dsh-plugin) v0.3.0（上游 commit c59488f），已移植到 DeepSeek Harness `0.3.0-rc.3`。版本记录见 [CHANGELOG.md](CHANGELOG.md)。