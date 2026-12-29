# @dradai/dsh-web-updater

[English](README.md) | 中文

[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.2%20%7C%200.4.0--rc.1%20%7C%200.4.1--alpha.1-4d6bfe?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)

在 DSH Web 设置页检查新的 RC 版本并更新 DSH Web。

## 兼容性

| 项目 | 值 |
|---|---|
| 支持的 DSH | `^0.3.0-rc.2 \|\| ^0.4.0-rc.1 \|\| ^0.4.1-alpha.1` |
| 已验证的 DSH | `0.3.0-rc.2`、`0.4.0-rc.1`、`0.4.0-rc.2`、`0.4.1-alpha.1` |
| 已验证的 Node.js | 24 |

## 安装

```sh
dsh plugin --profile web add @dradai/dsh-web-updater
```

也可从本地目录安装：`dsh plugin --profile web add /path/to/dsh-web-updater`。

## 用法

打开 **设置 → 通用 → 版本与更新**，在「当前版本」一行右侧注入按钮，提供两个状态：

- **检查更新**：向 npm registry（默认 `https://registry.npmjs.org`，失败回退 `https://registry.npmmirror.com`）查询 `@deepseek-ai/dsh` 高于当前版本的 RC（忽略 alpha）。发现新 RC 后按钮变为 **去更新** 并显示目标版本。
- **去更新**：弹出确认框后启动独立后台进程。由于更新过程会停用插件并重启 DSH Web，该进程独立于 Web 服务运行。

更新流程：

1. 将 `cordis.patch.yml`、`package.json`、`pnpm-lock.yaml` 备份到 `$DSH_HOME/dsh-web-updater/backups/`。
2. 向 `cordis.patch.yml` 追加 `disabled: true` 覆盖，停用已安装组合包的全部活跃插件行；核心 `@deepseek-ai/dsh-base` / `@deepseek-ai/dsh-web-app` 与本更新插件自身保持启用，以维持 Web 界面和更新状态可见。
3. 执行 `npm install -g @deepseek-ai/dsh@<目标版本>`。
4. 通过 systemd 用户单元重启 DSH Web；无 systemd 时用 detached 自拉起进程重启，并等待新版本响应。
5. 按原顺序逐个恢复停用过的组合包：先按 `engines.dsh` 判定兼容性，缺失时按 `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` 的 `peerDependencies` 判定；不兼容的组合包保持停用并写入结果。

安装或验证失败时，后台进程会恢复备份的 patch，并尝试回退安装原 DSH 版本后重启。

## HTTP 路由

除供后台进程轮询的回环健康检查外，所有路由均为 owner-only（`auth: required`）。

| 方法 | 路径 | 用途 |
|---|---|---|
| `GET` | `/api/dsh-web-updater/status` | 当前版本、最近检查结果、最近更新状态 |
| `POST` | `/api/dsh-web-updater/check` | 立即检查最新 RC |
| `POST` | `/api/dsh-web-updater/update` | 用 `{ "version": "<目标版本>" }` 启动更新 |
| `GET` | `/api/dsh-web-updater/health` | 仅回环的 `{ ok, version, bootId }` |

## 要求与限制

- 需要 POSIX 宿主，且 `@deepseek-ai/dsh` 以全局 npm 方式安装（或通过 `DSH_CLI_PACKAGE_DIR` 指向其目录）。
- profile 需启用 HMR，行级 `disabled` 改动才能即时生效；否则在下一次重启时生效。
- 仅检查 `@deepseek-ai/dsh` 的 RC 版本；不管理插件版本、插件配置、回滚页面或远端机器。
- 更新会中断正在进行的 DSH Web 会话。

## 开发与测试

```sh
npm test
```

## 许可

MIT — 见 [LICENSE](LICENSE)。

仓库：https://github.com/DraDai/dsh-web-updater
