/** Detached updater process entry point. */
import { spawn } from 'node:child_process'
import { openSync } from 'node:fs'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { resolveRestartPlan, runUpdate } from './lib/updater.js'

const configPath = process.argv[2]
if (!configPath) {
  console.error('[dsh-web-updater] helper requires a config path')
  process.exit(1)
}
const config = JSON.parse(await readFile(configPath, 'utf8'))

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const deps = {
  log: (...args) => console.error('[dsh-web-updater]', ...args),
  sleep,
  now: () => new Date().toISOString(),
  mkdir: async (dir) => { await mkdir(dir, { recursive: true }) },
  readFile: async (file) => {
    try { return await readFile(file, 'utf8') } catch { return null }
  },
  writeFile: async (file, content) => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, content)
  },
  copyFile: async (from, to) => {
    await mkdir(dirname(to), { recursive: true })
    await copyFile(from, to)
  },
  runCommand: (command, args) => new Promise((resolve) => {
    const child = spawn(command, args, { env: config.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('error', (error) => resolve({ code: 1, stdout, stderr: stderr + '\n' + error.message }))
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
  }),
  launchRestart: async () => {
    const plan = resolveRestartPlan({
      env: config.env,
      cgroupText: config.cgroupText,
      pid: config.pid,
      argv: config.argv,
      execPath: config.execPath,
      cwd: config.cwd,
    })
    const logFd = openSync(join(config.stateDir, 'host.log'), 'a')
    const child = spawn(plan.command, plan.args, {
      cwd: plan.cwd,
      env: plan.env,
      detached: true,
      stdio: ['ignore', logFd, logFd],
    })
    child.on('error', (error) => console.error('[dsh-web-updater] restart failed:', error))
    child.unref()
  },
  fetchStatus: async () => {
    for (const path of ['/api/dsh-web-updater/health', '/']) {
      try {
        const response = await fetch(`http://127.0.0.1:${config.port}${path}`, {
          headers: { host: `127.0.0.1:${config.port}` },
          signal: AbortSignal.timeout(3000),
          cache: 'no-store',
        })
        if (response.status < 500) return { ok: true, version: await deps.cliVersion() }
      } catch {}
    }
    return null
  },
  cliVersion: async () => {
    const text = await deps.readFile(join(config.cliPackageDir, 'package.json'))
    return text ? JSON.parse(text).version : null
  },
}

const result = await runUpdate(config, deps)
console.error('[dsh-web-updater] result:', result.status, result.reason ?? '')