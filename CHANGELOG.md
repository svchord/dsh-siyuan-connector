# Changelog

## 0.6.0

### Bug Fixes

* 插件卸载时通过 `ctx.effect` 释放 MCP 服务器注册、系统提示词段与事件监听，测试路由也随注入作用域撤销。
* 设置页收到未知的 Host 错误码时回退为 `unavailable`，并清理未使用的样式和过时的 DOM 标识。
* 修正 `package.json` 中的仓库、主页与 issue 链接。

### Refactors

* 将 URL/Token 校验常量、纯函数与错误码列表统一到 `src/shared.ts`，Host 测试路由与设置页共用同一套规则。
* MCP 服务器注册失败改为记录日志并在下次配置或凭据变化时重试，避免异步凭据读取抛出未处理异常。

## 0.5.2

### Features

* API Token 改为可选：未存储 Token 时注册不带 `Authorization` 头的 MCP 服务器，允许空 Token 测试连接，并支持在勾选「保存时移除 Token」时测试免鉴权连接。

## 0.5.1

### Bug Fixes

* 构建脚本从 esbuild 自定义脚本迁移到 `tsdown`（Rolldown），与官方 DSH 包构建工具保持一致。

## 0.5.0

### Features

* 源码改用 TypeScript（`src/**/*.ts(x)`，构建到 `lib/`）。
* 新增基于 DSH 基础组件的浏览器设置页：MCP 地址、存入 DSH 凭据 `SIYUAN_API_TOKEN` 的 API Token、工具加载方式、测试连接。
* `url`/`toolLoading` 改为易变配置，新增需认证的 Host 测试路由与 8 种界面语言。

## 0.4.0

### Features

* 从配置型 bundle 改为与官方 MCP 型连接器同构的 Host 插件：自有插件行、`ctx.mcpManager.register`、系统提示词引导、8 个 locale、`docs/DETAIL` 预览。

## 0.3.0-port.3 及更早

* 纯连接器 bundle，只插 `mcp-server-siyuan-plugin` 行。