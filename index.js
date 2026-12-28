/** Host half of @dradai/dsh-web-updater: owner-only check/update routes. */
import { randomUUID } from 'node:crypto'
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchUpdateInfo } from './lib/registry.js'
import { compareVersions, newestRc } from './lib/semver.js'
import { resolveCliPackageDir, resolvePaths } from './lib/paths.js'
import { resolveRestartPlan } from './lib/updater.js'

export const name = 'dsh-web-updater'
export const inject = ['webServer']

const STATUS_PATH = '/api/dsh-web-updater/status'
const CHECK_PATH = '/api/dsh-web-updater/check'
const UPDATE_PATH = '/api/dsh-web-updater/update'
const HEALTH_PATH = '/api/dsh-web-updater/health'
const MAX_BODY_BYTES = 16 * 1024
const CHECK_CACHE_MS = 60_000
const BOOT_ID = randomUUID()
const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function methodNotAllowed(res, allow) {
  res.setHeader('allow', allow)
  sendJson(res, 405, { code: 'method-not-allowed', message: `use ${allow}` })
}

function requireOwner(peer, res) {
  if (peer?.principal?.kind === 'owner') return true
  sendJson(res, 403, { code: 'forbidden', message: 'owner access required' })
  return false
}

async function drainBody(req, limit) {
  let total = 0
  let body = ''
  for await (const chunk of req) {
    total += chunk.length
    if (total > limit) {
      const error = new Error('request body too large')
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    body += chunk.toString('utf8')
  }
  return body
}

function readState(stateFile) {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8'))
  } catch {
    return null
  }
}

function loopbackHost(req) {
  const host = String(req.headers.host ?? '')
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host)
}

export function apply(ctx) {
  const paths = resolvePaths()
  const cliPackageDir = resolveCliPackageDir()
  mkdirSync(paths.stateDir, { recursive: true })
  let checkCache = null
  let updatePending = false

  const currentVersion = () => {
    try {
      return JSON.parse(readFileSync(join(cliPackageDir, 'package.json'), 'utf8')).version
    } catch {
      return null
    }
  }

  async function checkForUpdate(force = false) {
    const version = currentVersion()
    if (!version) throw new Error('could not read running DSH version')
    if (!force && checkCache && Date.now() < checkCache.expiresAt && checkCache.payload.current === version) {
      return checkCache.payload
    }
    const payload = await fetchUpdateInfo({ currentVersion: version })
    checkCache = { payload, expiresAt: Date.now() + CHECK_CACHE_MS }
    return payload
  }

  function readCgroupText() {
    try {
      return readFileSync('/proc/self/cgroup', 'utf8')
    } catch {
      return ''
    }
  }

  function launchHelper(targetVersion) {
    const plan = resolveRestartPlan({ env: process.env, cgroupText: readCgroupText() })
    const configFile = join(paths.stateDir, 'run.json')
    const cgroupText = readCgroupText()
    const config = {
      targetVersion,
      currentVersion: currentVersion(),
      profileDir: paths.profileDir,
      profileName: paths.profileName,
      cliPackageDir,
      dshHome: paths.dshHome,
      stateDir: paths.stateDir,
      stateFile: paths.stateFile,
      backupsDir: paths.backupsDir,
      port: ctx.webServer.port ?? 8080,
      pluginDir: PLUGIN_DIR,
      pid: process.pid,
      argv: process.argv,
      execPath: process.execPath,
      cwd: process.cwd(),
      cgroupText,
      env: { ...process.env, DSH_WEB_UPDATER_HELPER: '1' },
      startedAt: new Date().toISOString(),
      restartMode: plan.mode,
    }
    writeFileSync(configFile, JSON.stringify(config), { mode: 0o600 })
    const helperArgs = [join(PLUGIN_DIR, 'updater.js'), configFile]
    const child = plan.mode === 'systemd'
      ? spawn('systemd-run', [
          '--user', '--scope', '--collect',
          `--unit=dsh-web-updater-${randomUUID().slice(0, 8)}`,
          process.execPath, ...helperArgs,
        ], { detached: true, stdio: 'ignore', env: config.env })
      : spawn(process.execPath, helperArgs, { detached: true, stdio: 'ignore', env: config.env })
    child.on('error', (error) => console.error('[dsh-web-updater] helper failed to start:', error))
    child.unref()
    return plan.mode
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'anonymous',
    path: HEALTH_PATH,
    handler: (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        methodNotAllowed(res, 'GET, HEAD')
        return
      }
      if (!loopbackHost(req)) {
        sendJson(res, 403, { code: 'forbidden', message: 'loopback only' })
        return
      }
      sendJson(res, 200, { ok: true, version: currentVersion(), bootId: BOOT_ID })
    },
  }), `dsh-web-updater: GET ${HEALTH_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: STATUS_PATH,
    handler: (req, res, peer) => {
      if (!requireOwner(peer, res)) return
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        methodNotAllowed(res, 'GET, HEAD')
        return
      }
      const state = readState(paths.stateFile)
      const running = state?.status === 'running' && Date.now() - Date.parse(state.startedAt ?? 0) < 10 * 60_000
      sendJson(res, 200, {
        ok: true,
        bootId: BOOT_ID,
        version: currentVersion(),
        state,
        updateInProgress: running || updatePending,
        lastCheck: checkCache?.payload ?? null,
      })
    },
  }), `dsh-web-updater: GET ${STATUS_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: CHECK_PATH,
    handler: async (req, res, peer) => {
      if (!requireOwner(peer, res)) return
      if (req.method !== 'POST') {
        methodNotAllowed(res, 'POST')
        return
      }
      try {
        await drainBody(req, MAX_BODY_BYTES)
      } catch {
        sendJson(res, 400, { code: 'bad-request', message: 'could not read request body' })
        return
      }
      try {
        const payload = await checkForUpdate(true)
        sendJson(res, 200, payload)
      } catch (error) {
        console.error('[dsh-web-updater] check failed:', error)
        sendJson(res, 502, { code: 'check-failed', message: 'could not reach npm registry' })
      }
    },
  }), `dsh-web-updater: POST ${CHECK_PATH}`)

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: UPDATE_PATH,
    handler: async (req, res, peer) => {
      if (!requireOwner(peer, res)) return
      if (req.method !== 'POST') {
        methodNotAllowed(res, 'POST')
        return
      }
      const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase()
      if (essence !== 'application/json') {
        sendJson(res, 415, { code: 'unsupported-media-type', message: 'content-type must be application/json' })
        return
      }
      let body
      try {
        body = JSON.parse(await drainBody(req, MAX_BODY_BYTES) || '{}')
      } catch {
        sendJson(res, 400, { code: 'bad-request', message: 'invalid JSON body' })
        return
      }
      const state = readState(paths.stateFile)
      if (updatePending || state?.status === 'running') {
        sendJson(res, 202, { ok: true, mode: 'pending', alreadyRunning: true })
        return
      }
      try {
        const info = await checkForUpdate(true)
        const requested = body?.version
        if (!info.hasUpdate || requested !== info.latest) {
          sendJson(res, 409, { code: 'version-mismatch', message: 'requested version is not the latest RC', latest: info.latest })
          return
        }
        if (newestRc(Object.keys({ [info.latest]: {} }), info.current) !== info.latest || compareVersions(info.latest, info.current) <= 0) {
          sendJson(res, 409, { code: 'invalid-target', message: 'target version is not newer than current' })
          return
        }
        updatePending = true
        const restartMode = launchHelper(info.latest)
        sendJson(res, 202, { ok: true, from: info.current, to: info.latest, mode: 'started', restartMode })
        if (restartMode === 'self') setTimeout(() => process.exit(0), 300)
      } catch (error) {
        updatePending = false
        console.error('[dsh-web-updater] update failed to start:', error)
        sendJson(res, 502, { code: 'update-start-failed', message: 'could not start update' })
      }
    },
  }), `dsh-web-updater: POST ${UPDATE_PATH}`)
}