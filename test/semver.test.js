import test from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions, satisfies, newestRc, parseVersion } from '../lib/semver.js'

test('parseVersion handles prerelease and build metadata', () => {
  assert.deepEqual(parseVersion('0.3.0-rc.2'), { major: 0, minor: 3, patch: 0, prerelease: ['rc', '2'], raw: '0.3.0-rc.2' })
  assert.equal(parseVersion('0.3.0-rc.2+build.1').prerelease.join('.'), 'rc.2')
  assert.equal(parseVersion('not-a-version'), null)
})

test('compareVersions follows SemVer 2.0.0 prerelease ordering', () => {
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0-rc.5'), -1)
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0'), -1)
  assert.equal(compareVersions('0.4.0-alpha.3', '0.4.0-rc.1'), -1)
  assert.equal(compareVersions('0.3.0-rc.10', '0.3.0-rc.2'), 1)
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0-rc.2'), 0)
})

test('satisfies prerelease ranges the same way DSH engines.dsh does', () => {
  assert.equal(satisfies('0.3.0-rc.2', '^0.3.0-rc.2'), true)
  assert.equal(satisfies('0.3.0-rc.5', '^0.3.0-rc.2'), true)
  assert.equal(satisfies('0.4.0-rc.1', '^0.3.0-rc.2'), false)
  assert.equal(satisfies('0.4.0-rc.1', '^0.4.0-rc.1'), true)
  assert.equal(satisfies('0.4.0-rc.1', '^0.3.0-rc.2 || ^0.4.0-rc.1'), true)
  assert.equal(satisfies('0.3.0-rc.1', '^0.3.0-rc.2 || ^0.4.0-rc.1'), false)
  assert.equal(satisfies('1.2.3', '>=1.2.0 <2.0.0-0'), true)
  assert.equal(satisfies('0.3.0-rc.2', '>=0.3.0 <0.4.0'), false)
  assert.equal(satisfies('0.4.0-rc.1', '~0.4.0-rc.1'), true)
  assert.equal(satisfies('0.5.0-rc.1', '~0.4.0-rc.1'), false)
  assert.equal(satisfies('0.3.0-rc.2', 'workspace:*'), false)
})

test('newestRc picks highest RC above current', () => {
  const versions = ['0.3.0-rc.2', '0.3.0-rc.5', '0.4.0-alpha.3', '0.4.0-rc.1', '0.2.9']
  assert.equal(newestRc(versions, '0.3.0-rc.2'), '0.4.0-rc.1')
  assert.equal(newestRc(['0.3.0-rc.1', '0.3.0-rc.2'], '0.3.0-rc.5'), null)
  assert.equal(newestRc(['0.3.0-rc.2', '0.3.0-rc.5'], '0.3.0-rc.2'), '0.3.0-rc.5')
})