import test from 'node:test'
import assert from 'node:assert/strict'
import { runUpdate } from '../lib/updater.js'
import { parseDumpConfig } from '../lib/patch.js'

function makeDeps({ target = '0.4.0-rc.1', compat = {} } = {}) {
  const files = new Map()
  const commands = []
  const states = []
  const dump = [
    '# == @deepseek-ai/dsh-base',
    '- id: hmr',
    "  name: '@deepseek-ai/dsh-hmr'",
    '# == @dradai/dsh-web-restart',
    '- id: dsh-web-restart',
    "  name: '@dradai/dsh-web-restart'",
    '# == demo-incompatible',
    '- id: demo-incompatible',
    '  name: demo-incompatible',
  ].join('\n')
  files.set('/profile/cordis.patch.yml', '- id: compact\n  disabled: false\n')
  files.set('/profile/package.json', JSON.stringify({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@dradai/dsh-web-restart', 'demo-incompatible'] } } }))
  files.set('/profile/node_modules/@dradai/dsh-web-restart/package.json', JSON.stringify({ name: '@dradai/dsh-web-restart', engines: { dsh: '^0.3.0-rc.2 || ^0.4.0-rc.1' } }))
  files.set('/profile/node_modules/demo-incompatible/package.json', JSON.stringify({ name: 'demo-incompatible', engines: { dsh: '^0.3.0-rc.2' } }))
  const deps = {
    log: () => {},
    sleep: async () => {},
    now: () => '2026-12-29T00:00:00.000Z',
    mkdir: async () => {},
    readFile: async (p) => files.get(p) ?? null,
    writeFile: async (p, c) => { files.set(p, c) },
    copyFile: async (from, to) => { files.set(to, files.get(from)) },
    runCommand: async (cmd, args) => {
      commands.push([cmd, ...args])
      if (args.includes('--dump-config')) return { code: 0, stdout: dump, stderr: '' }
      return { code: 0, stdout: '', stderr: '' }
    },
    launchRestart: () => {},
    fetchStatus: async () => ({ ok: true, version: target }),
    cliVersion: async () => target,
    resolveManifest: (name) => `/profile/node_modules/${name}/package.json`,
  }
  return { deps, files, commands, states }
}

test('runUpdate disables all non-core plugins, upgrades, and re-enables only compatible ones', async () => {
  const { deps, files, commands } = makeDeps()
  await runUpdate({
    targetVersion: '0.4.0-rc.1', currentVersion: '0.3.0-rc.2',
    profileDir: '/profile', profileName: 'web', cliPackageDir: '/cli/node_modules/@deepseek-ai/dsh',
    dshHome: '/home', stateFile: '/home/state.json', backupsDir: '/home/backups/1',
    port: 8080, pluginDir: '/plugin', startArgs: [],
  }, deps)
  const state = JSON.parse(files.get('/home/state.json'))
  assert.equal(state.status, 'done')
  assert.equal(state.to, '0.4.0-rc.1')
  assert.deepEqual(state.enabled, ['@dradai/dsh-web-restart'])
  assert.equal(state.skipped.length, 1)
  assert.equal(state.skipped[0].name, 'demo-incompatible')
  const finalPatch = files.get('/profile/cordis.patch.yml')
  assert.ok(finalPatch.startsWith('- id: compact\n  disabled: false\n'))
  assert.equal(finalPatch.includes('@dradai/dsh-web-restart'), false)
  assert.equal(finalPatch.includes('# dsh-web-updater:disabled demo-incompatible'), true)
  assert.ok(commands.some(c => c[0] === 'npm' && c.includes('@deepseek-ai/dsh@0.4.0-rc.1')))
})

test('runUpdate restores patch and reports failure when install fails', async () => {
  const { deps, files } = makeDeps()
  deps.runCommand = async (cmd, args) => {
    if (args.includes('--dump-config')) return { code: 0, stdout: '# == @dradai/dsh-web-restart\n- id: dsh-web-restart\n  name: @dradai/dsh-web-restart\n', stderr: '' }
    if (cmd === 'npm') return { code: 1, stdout: '', stderr: 'ENOTFOUND' }
    return { code: 0, stdout: '', stderr: '' }
  }
  await runUpdate({
    targetVersion: '0.4.0-rc.1', currentVersion: '0.3.0-rc.2',
    profileDir: '/profile', profileName: 'web', cliPackageDir: '/cli/node_modules/@deepseek-ai/dsh',
    dshHome: '/home', stateFile: '/home/state.json', backupsDir: '/home/backups/1',
    port: 8080, pluginDir: '/plugin', startArgs: [],
  }, deps)
  const state = JSON.parse(files.get('/home/state.json'))
  assert.equal(state.status, 'failed')
  assert.equal(files.get('/profile/cordis.patch.yml'), '- id: compact\n  disabled: false\n')
})
test('runUpdate re-enables compatible component rows individually and leaves incompatible ones disabled', async () => {
  const { deps, files } = makeDeps()
  deps.runCommand = async (cmd, args) => {
    if (args.includes('--dump-config')) return { code: 0, stdout: [
      '# == @deepseek-ai/dsh-base',
      '- id: hmr',
      '  name: @deepseek-ai/dsh-hmr',
      '# == dsh-better-sidebar',
      '- id: better-sidebar',
      '  name: dsh-better-sidebar',
      '# == demo-incompatible',
      '- id: demo-incompatible',
      '  name: demo-incompatible',
    ].join('\n'), stderr: '' }
    return { code: 0, stdout: '', stderr: '' }
  }
  files.set('/profile/package.json', JSON.stringify({ dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-better-sidebar', 'demo-incompatible'] } } }))
  files.set('/profile/node_modules/dsh-better-sidebar/package.json', JSON.stringify({ name: 'dsh-better-sidebar', engines: { dsh: '^0.3.0-rc.2 || ^0.4.0-rc.1' } }))
  await runUpdate({
    targetVersion: '0.4.0-rc.1', currentVersion: '0.3.0-rc.2',
    profileDir: '/profile', profileName: 'web', cliPackageDir: '/cli/node_modules/@deepseek-ai/dsh',
    dshHome: '/home', stateFile: '/home/state.json', backupsDir: '/home/backups/1',
    port: 8080, pluginDir: '/plugin', startArgs: [],
  }, deps)
  const state = JSON.parse(files.get('/home/state.json'))
  assert.deepEqual(state.enabled, ['dsh-better-sidebar'])
  assert.equal(state.skipped[0].name, 'demo-incompatible')
  const patch = files.get('/profile/cordis.patch.yml')
  assert.equal(patch.includes('better-sidebar'), false)
  assert.equal(patch.includes('# dsh-web-updater:disabled demo-incompatible'), true)
})
