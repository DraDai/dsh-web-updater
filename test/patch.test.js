import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDumpConfig, rowsToDisable, buildDisableBlocks, stripDisableBlocks, hasDisabledOverride } from '../lib/patch.js'

const DUMP = [
  '# == @deepseek-ai/dsh-base',
  '- id: hmr',
  "  name: '@deepseek-ai/dsh-hmr'",
  '  disabled: false',
  '# == @deepseek-ai/dsh-web-app',
  '- id: ui-settings-general',
  "  name: '@deepseek-ai/dsh-client-ui-settings-general'",
  '# == @dradai/dsh-web-restart',
  '- id: dsh-web-restart',
  "  name: '@dradai/dsh-web-restart'",
  '# == dsh-market, patched by /home/aowu/.dsh/profiles/web/cordis.patch.yml',
  '- id: dsh-market-panel',
  '  name: dsh-market',
  '  disabled: true',
  '# == /home/aowu/.dsh/profiles/web/cordis.patch.yml',
  '- id: alert-trigger',
  '  disabled: false',
  "  name: '@dradai/dsh-alert-trigger'",
].join('\n')

test('parseDumpConfig extracts bundle grouping and disabled state', () => {
  const rows = parseDumpConfig(DUMP)
  assert.equal(rows.length, 5)
  assert.equal(rows[0].bundle, '@deepseek-ai/dsh-base')
  assert.equal(rows[2].bundle, '@dradai/dsh-web-restart')
  assert.equal(rows[3].disabled, true)
  assert.equal(rows[4].bundle, null)
})

test('rowsToDisable skips core bundles and already-disabled rows', () => {
  const rows = rowsToDisable(parseDumpConfig(DUMP))
  assert.deepEqual(rows.map(r => r.id), ['dsh-web-restart'])
})

test('disable blocks are removable per bundle without touching user patch', () => {
  const original = '- id: compact\n  disabled: false\n'
  const rows = [
    { id: 'dsh-web-restart', bundle: '@dradai/dsh-web-restart' },
    { id: 'market-card', bundle: 'dsh-market' },
  ]
  const patched = buildDisableBlocks(rows, original)
  assert.equal(hasDisabledOverride(patched, 'dsh-web-restart'), true)
  const afterOnlyRestart = stripDisableBlocks(patched, '@dradai/dsh-web-restart')
  assert.equal(hasDisabledOverride(afterOnlyRestart, 'dsh-web-restart'), false)
  assert.equal(hasDisabledOverride(afterOnlyRestart, 'market-card'), true)
  assert.equal(stripDisableBlocks(afterOnlyRestart), original)
})