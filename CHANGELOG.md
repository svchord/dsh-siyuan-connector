# Changelog

## [0.10.0](https://github.com/svchord/dsh-siyuan-connector/compare/v0.9.1...v0.10.0) (2026-12-28)


### Features

* support DSH 0.4.0-rc.1 ([5562dc8](https://github.com/svchord/dsh-siyuan-connector/commit/5562dc86a0279fc878d4cf038a3ec0887d919f3d6cacc72b76bef04cc4e2f389))

## [0.9.1](https://github.com/svchord/dsh-siyuan-connector/compare/v0.9.0...v0.9.1) (2026-12-18)


### Bug Fixes

* resolve bundled devtools outside host module router ([a21f8f6](https://github.com/svchord/dsh-siyuan-connector/commit/a21f8f673dcf209c065a9dafca939633c6fdeabc0055a2b2b5298f533897fcf2))

## [0.9.0](https://github.com/svchord/dsh-siyuan-connector/compare/v0.8.1...v0.9.0) (2026-12-18)


### Features

* refine SiYuan settings and use bundled devtools ([09a78d8](https://github.com/svchord/dsh-siyuan-connector/commit/09a78d8a6054d4019333dea19297718b32023ba3854ee1ec9b70059caa5297d6))

## [0.8.1](https://github.com/svchord/dsh-siyuan-connector/compare/v0.8.0...v0.8.1) (2026-12-18)


### Bug Fixes

* update siyuan-devtools to 0.5.1 ([fdc4753](https://github.com/svchord/dsh-siyuan-connector/commit/fdc4753f351c8bf7a30058b131ca9ca64ce15c233ae746812ae6c1361e43fcb4))

## [0.8.0](https://github.com/svchord/dsh-siyuan-connector/compare/v0.7.0...v0.8.0) (2026-12-18)


### Features

* bundle siyuan-devtools and add copyable developer tools diagnostics ([bf56122](https://github.com/svchord/dsh-siyuan-connector/commit/bf561228b412ba93732b1011b62cc02ff0e365da5e939518153ad2c10b779bd1))


### Bug Fixes

* update siyuan-devtools to 0.5.0 ([205c8bf](https://github.com/svchord/dsh-siyuan-connector/commit/205c8bf02ef53251853c0ad58943d1390c72225f8eae7d09f5096adf28f46363))
* use bare npx for developer tools fallback on Windows ([c633e01](https://github.com/svchord/dsh-siyuan-connector/commit/c633e01daf07a29533566d92df308d45e9f1b98b3ee67c64ea1a1503ad4ccd20))

## [0.7.0](https://github.com/svchord/dsh-siyuan-connector/compare/v0.6.2...v0.7.0) (2026-12-17)


### Features

* add developer tools tab with independent settings and test connection ([2dc3d44](https://github.com/svchord/dsh-siyuan-connector/commit/2dc3d4486b1aaa8f85418eb756bf6e9d34200c5bf4d4291a843ad9412d2e2180))

## [0.6.2](https://github.com/svchord/dsh-siyuan-connector/compare/v0.6.1...v0.6.2) (2026-12-17)


### Bug Fixes

* **ci:** exempt DSH rc packages from release-age policy ([6f24747](https://github.com/svchord/dsh-siyuan-connector/commit/6f24747107e7fc19a761471c8cbbdc4b37bf07511237ba425e7fff6a8c6383c7))

## [0.6.1](https://github.com/svchord/dsh-siyuan-connector/compare/v0.6.0...v0.6.1) (2026-12-17)


### Bug Fixes

* make settings save atomic with config rollback ([78b5958](https://github.com/svchord/dsh-siyuan-connector/commit/78b5958ea4edd6f8e98389452d289685d39f52273d32a4bd7e916c352a3e15f5))

## [0.6.0](https://github.com/svchord/dsh-siyuan-connector/compare/v0.5.2...v0.6.0) (2026-12-17)


### Features

* centralize validation and dispose host resources on unload ([4f89e4a](https://github.com/svchord/dsh-siyuan-connector/commit/4f89e4aa07ce329c20ee5de137837709a7046ef5e8ebe366166d3c2d5888f169))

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
