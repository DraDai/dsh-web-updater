import test from 'node:test'
import assert from 'node:assert/strict'
import { pluginCompatibility } from '../lib/compatibility.js'

test('engines.dsh alone decides when present', () => {
  assert.deepEqual(pluginCompatibility({ engines: { dsh: '^0.3.0-rc.2 || ^0.4.0-rc.1' } }, '0.4.0-rc.1'),
    { compatible: true, requirement: '^0.3.0-rc.2 || ^0.4.0-rc.1', source: 'engines.dsh' })
  assert.equal(pluginCompatibility({ engines: { dsh: '^0.3.0-rc.2' }, peerDependencies: { '@deepseek-ai/dsh': '*' } }, '0.4.0-rc.1').compatible, false)
  assert.equal(pluginCompatibility({ engines: { dsh: 'workspace:*' } }, '0.4.0-rc.1').compatible, false)
})

test('falls back to DSH peerDependencies when engines.dsh is absent', () => {
  assert.equal(pluginCompatibility({ peerDependencies: { '@deepseek-ai/dsh': '^0.3.0-rc.2 || ^0.4.0-rc.1' } }, '0.4.0-rc.1').compatible, true)
  assert.equal(pluginCompatibility({ peerDependencies: { '@deepseek-ai/dsh': '^0.3.0-rc.2', '@deepseek-ai/dsh-web-app': '^0.3.0-rc.2' } }, '0.4.0-rc.1').compatible, false)
  assert.equal(pluginCompatibility({ peerDependencies: { '@deepseek-ai/dsh': 'workspace:*', react: '^19.0.0' } }, '0.4.0-rc.1').compatible, true)
})

test('no declaration or missing manifest is compatible', () => {
  assert.equal(pluginCompatibility({}, '0.4.0-rc.1').compatible, true)
  assert.equal(pluginCompatibility(null, '0.4.0-rc.1').compatible, true)
})