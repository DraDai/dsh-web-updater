# DSH Web Updater Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans.

## Files

- `lib/semver.js` — SemVer parse/compare/range satisfies and `newestRc` selection.
- `lib/compatibility.js` — plugin compatibility from `engines.dsh` or DSH peerDependencies.
- `lib/patch.js` — dump-config parsing, marker-based `disabled: true` overrides, and restore.
- `lib/registry.js` — npm packument fetch (npmjs + npmmirror fallback) and newest RC pick.
- `lib/paths.js` — DSH_HOME / profile / global CLI resolution and state file helpers.
- `lib/updater.js` — detached helper orchestration and restart planning.
- `index.js` — Host routes `/api/dsh-web-updater/{status,check,update}`.
- `client.js` — settings slot `settings.general.group.updates.item` button + confirmation.
- `test/*.test.js` — unit tests for every pure module plus orchestration with fake deps.
- `README.md`, `README.zh.md`, `LICENSE`, `.gitignore`, `icon.svg`, `locale/*.json`.

## Tasks

1. Write failing tests for `semver`, `compatibility`, `patch`, `registry` and `updater` (RED).
2. Implement the pure modules until tests pass (GREEN).
3. Implement Host routes and detached helper; verify with unit tests and a local fake host.
4. Implement Client slot injection, check/update/confirmation/result UI.
5. Write bilingual README, compatibility badges/section, LICENSE, .gitignore.
6. Docker 0.3.0-rc.2 → 0.4.0-rc.1 real-browser end-to-end acceptance, no live 8080.
7. Create public GitHub repo and push (no Release unless asked).