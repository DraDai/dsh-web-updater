import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchUpdateInfo, pickNewestRc } from '../lib/registry.js'

test('pickNewestRc ignores alpha and older versions', () => {
  assert.equal(pickNewestRc(['0.3.0-rc.5', '0.4.0-alpha.3', '0.4.0-rc.1'], '0.3.0-rc.2'), '0.4.0-rc.1')
  assert.equal(pickNewestRc(['0.3.0-rc.2'], '0.3.0-rc.2'), null)
})

test('fetchUpdateInfo falls back to mirror and reports newest RC', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    if (url.includes('npmjs.org')) throw new Error('network down')
    return { ok: true, json: async () => ({ versions: { '0.3.0-rc.2': {}, '0.4.0-rc.1': {}, '0.4.0-alpha.3': {} } }) }
  }
  const info = await fetchUpdateInfo({ currentVersion: '0.3.0-rc.2', fetchImpl, registries: ['https://registry.npmjs.org', 'https://registry.npmmirror.com'] })
  assert.equal(info.latest, '0.4.0-rc.1')
  assert.equal(info.hasUpdate, true)
  assert.equal(info.registry, 'https://registry.npmmirror.com')
  assert.equal(calls.length, 2)
})

test('fetchUpdateInfo throws when all registries fail', async () => {
  await assert.rejects(() => fetchUpdateInfo({ currentVersion: '0.3.0-rc.2', fetchImpl: async () => { throw new Error('down') }, registries: ['https://a'] }), /registry-unavailable/)
})