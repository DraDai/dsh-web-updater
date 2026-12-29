# @dradai/dsh-web-updater

English | [中文](README.zh.md)

[![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.2%20%7C%200.4.0--rc.1%20%7C%200.4.1--alpha.1-4d6bfe?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)

Check for newer DSH RC releases and update DSH Web from the Settings page.

## Compatibility

| Item | Value |
|---|---|
| Supported DSH | `^0.3.0-rc.2 \|\| ^0.4.0-rc.1 \|\| ^0.4.1-alpha.1` |
| Verified DSH | `0.3.0-rc.2`, `0.4.0-rc.1`, `0.4.0-rc.2`, `0.4.1-alpha.1` |
| Verified Node.js | 24 |

## Install

```sh
dsh plugin --profile web add @dradai/dsh-web-updater
```

Or install from a local checkout: `dsh plugin --profile web add /path/to/dsh-web-updater`.

## Usage

Open **Settings → General → Version & Updates**. A button is injected on the right side of the **Current version** row, with two states:

- **Check for updates**: queries the npm registry (`https://registry.npmjs.org`, falling back to `https://registry.npmmirror.com`) for `@deepseek-ai/dsh` RC versions higher than the running version, ignoring alpha releases. When one exists, the button changes to **Update now** and shows the target version.
- **Update now**: asks for confirmation, then launches a detached helper process. Because the update disables plugins and restarts DSH Web, the helper continues independently of the Web process.

The update sequence:

1. Back up `cordis.patch.yml`, `package.json` and `pnpm-lock.yaml` under `$DSH_HOME/dsh-web-updater/backups/`.
2. Disable every active plugin row belonging to installed bundles by appending `disabled: true` overrides to `cordis.patch.yml`; the core `@deepseek-ai/dsh-base` / `@deepseek-ai/dsh-web-app` bundles and this updater plugin itself stay enabled so the Web UI and progress status remain available.
3. Run `npm install -g @deepseek-ai/dsh@<target>`.
4. Restart DSH Web via the systemd user unit when available, otherwise via a detached self-respawn helper, and wait for the target version to answer.
5. Re-enable the disabled bundles one by one, checking each package manifest: `engines.dsh` first, then `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` `peerDependencies` when `engines.dsh` is absent. Incompatible bundles stay disabled and are reported in the result.

If installation or verification fails, the helper restores the backed-up patch and attempts to reinstall the previous DSH version before restarting.

## HTTP routes

All routes are owner-only (`auth: required`), except the loopback health route used by the helper.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/dsh-web-updater/status` | Running version, last check, last update state |
| `POST` | `/api/dsh-web-updater/check` | Force a registry check for the newest RC |
| `POST` | `/api/dsh-web-updater/update` | Start the update with `{ "version": "<target>" }` |
| `GET` | `/api/dsh-web-updater/health` | Loopback-only `{ ok, version, bootId }` for the helper |

## Requirements and limitations

- POSIX host with a global npm installation of `@deepseek-ai/dsh` (or `DSH_CLI_PACKAGE_DIR` pointing to it).
- HMR enabled in the profile so row-level `disabled` changes apply without a per-plugin restart; otherwise the disabled state applies on the next restart.
- Only checks RC versions of `@deepseek-ai/dsh`; does not manage plugin versions, plugin settings, rollback UI, or remote machines.
- Updating interrupts active DSH Web sessions.

## Development and test

```sh
npm test
```

## License

MIT — see [LICENSE](LICENSE).

Repository: https://github.com/DraDai/dsh-web-updater
