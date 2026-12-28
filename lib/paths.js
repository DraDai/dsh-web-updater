/** Resolve DSH_HOME, profile and global CLI paths. */
import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export function resolvePaths({ env = process.env, home = homedir() } = {}) {
  const dshHome = env.DSH_HOME ? resolve(env.DSH_HOME) : join(home, '.dsh')
  const profileName = env.DSH_PROFILE || 'web'
  const profileDir = join(dshHome, 'profiles', profileName)
  const stateDir = join(dshHome, 'dsh-web-updater')
  return { dshHome, profileName, profileDir, stateDir, stateFile: join(stateDir, 'state.json'), backupsDir: join(stateDir, 'backups') }
}

export function resolveCliPackageDir({ env = process.env, execFileSyncImpl = null } = {}) {
  if (env.DSH_CLI_PACKAGE_DIR) return resolve(env.DSH_CLI_PACKAGE_DIR)
  const viaNpm = (execFileSyncImpl ?? execFileSync)('npm', ['root', '-g'], { encoding: 'utf8' }).trim()
  if (viaNpm) {
    const candidate = join(viaNpm, '@deepseek-ai', 'dsh')
    if (existsSync(join(candidate, 'package.json'))) return candidate
  }
  const npmPrefix = env.npm_config_prefix || join(homedir(), '.npm-global')
  const candidate = join(npmPrefix, 'lib', 'node_modules', '@deepseek-ai', 'dsh')
  if (existsSync(join(candidate, 'package.json'))) return candidate
  for (const bin of [join(npmPrefix, 'bin', 'dsh'), '/usr/local/bin/dsh', '/usr/bin/dsh']) {
    try {
      const real = realpathSync(bin)
      const pkg = resolve(dirname(real), '..')
      if (existsSync(join(pkg, 'package.json'))) return pkg
    } catch {}
  }
  return candidate
}

export function resolvePackageManifest(name, profileDir, cliPackageDir) {
  const roots = [join(profileDir, 'node_modules'), resolve(cliPackageDir, '..', '..')]
  for (const root of roots) {
    const file = join(root, name, 'package.json')
    if (existsSync(file)) return file
  }
  return null
}
