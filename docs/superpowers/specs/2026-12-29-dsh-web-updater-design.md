# @dradai/dsh-web-updater — 设计

日期：2026-12-29
状态：待确认

## 1. 范围

只做两个功能：**检查更新**与**更新**。不提供版本列表浏览、版本库、回滚页面、渠道切换或定时检查。

界面落点：设置 → 通用 → 版本与更新（截图中的「当前版本：0.3.0-rc.2」所在分组）。通过 `settings.general.group.updates.item` 插槽在当前版本行后注入一行按钮：

- 无可用更新：按钮文案「检查更新」；点击后向 npm 查询 `@deepseek-ai/dsh`，若发现比当前版本新的 RC，按钮改为「去更新」，并在旁显示目标版本号。
- 有可用更新：按钮文案「去更新」；点击后弹出确认框，说明将停用全部已安装插件、升级并重启 DSH Web（会话会中断），确认后开始更新。

## 2. 版本口径（已确认）

- 当前版本：运行中的 DSH 版本（Host 从全局 `@deepseek-ai/dsh/package.json` 读取）。
- 目标版本：从 npm registry（默认 npmjs，失败回退 npmmirror）读取 `@deepseek-ai/dsh` 的 packument，在 `-rc.` 预发布版本中取 semver 大于当前版本的最高者；忽略 alpha 与稳定版。
- 无更高 RC 时按钮保持「检查更新」，并提示「已是最新 RC」。

## 3. 更新流程（已确认）

点击「去更新」→ 确认 → Host 以 owner-only 路由校验并启动**独立后台进程**（`updater.js`，detached），随后立即返回 202。独立进程保证插件自身被停用、DSH Web 重启期间流程不中断。

1. **备份**：保存 `$DSH_HOME/profiles/<profile>/cordis.patch.yml`、`package.json`、`pnpm-lock.yaml` 到 `$DSH_HOME/dsh-web-updater/backups/<timestamp>/`。
2. **停用全部已安装插件**：读取 `dsh --profile <profile> --dump-config` 的 bundle 分组，对 `dsh.profile.bundles` 中除核心 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app` 外的所有 bundle 的每一插件行写入 `disabled: true` 覆盖（保留原有覆盖项的其他字段）。HMR 开启时立即生效；核心 bundle 保持启用以维持 Web 界面。
3. **安装**：执行 `npm install -g @deepseek-ai/dsh@<target> --no-audit --no-fund`。失败则恢复备份并重启原版本。
4. **重启**：按当前进程环境选择 `systemctl --user --no-block restart <unit>` 或 detached self-respawn（沿用 `dsh-web-restart` 的判定），等待端口与 `/api/dsh-web-updater/status` 返回目标版本。
5. **逐个启用**：按原清单顺序逐个处理每个已停用 bundle：
   - 读取其 `package.json`：优先按 `engines.dsh` 做 semver 范围判定；缺失时按 `peerDependencies` 中所有 `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` 范围判定；二者都缺失视为兼容。
   - 兼容 → 移除本次写入的 `disabled: true` 覆盖（恢复原覆盖项），等待 HMR 生效后处理下一个。
   - 不兼容 → 保留 `disabled: true`，记录包名、声明范围与原因，继续下一个。
6. **结果**：将 `{ status, from, to, enabled, skipped }` 写入 `$DSH_HOME/dsh-web-updater/state.json`（0600）。UI 在重启后读取状态并展示已升级版本与跳过的插件清单。

## 4. 路由与安全

- `GET /api/dsh-web-updater/status`（owner-only，`auth: required`）：返回当前版本、最近一次检查缓存、最近一次更新结果与进行中状态。
- `POST /api/dsh-web-updater/check`（owner-only）：触发版本检查，返回 `{ current, latest, hasUpdate, checkedAt }`。
- `POST /api/dsh-web-updater/update`（owner-only）：body `{ version }`，校验版本确为检查得到的目标 RC，防重复触发，启动 detached helper 并返回 202。
- 不记录凭据、token 或会话内容；只写 `$DSH_HOME/dsh-web-updater` 与目标 profile 的 patch 文件。

## 5. 兼容性

- `engines.dsh`：`^0.3.0-rc.2 || ^0.4.0-rc.1`，覆盖升级前后两个版本。
- 已验证目标：Docker 独立实例 DSH 0.3.0-rc.2（起点）与 0.4.0-rc.1（升级目标），Node 24。

## 6. 验证

- 单元测试：semver 比较与 RC 筛选、`engines.dsh` / peer 兼容判定、patch 覆盖生成与恢复、更新编排（假 npm / 假 systemctl / 假 dump-config）。
- Docker 端到端：独立 `DSH_HOME` 起 0.3.0-rc.2 实例，真实浏览器点击「检查更新」→「去更新」→ 确认；验证插件全停用、安装新版本、重启、逐个恢复兼容插件并跳过声明不兼容的插件；不触碰宿主 8080。

## 7. 不做

- 不安装/升级 profile 内插件本身，不改插件配置，不做回滚页面，不轮询定时检查，不管理远端机器。