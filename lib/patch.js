/** Parse DSH dump-config and manage marker-based disabled overrides in cordis.patch.yml. */
export const DISABLE_MARKER = '# dsh-web-updater:disabled'
export const CORE_BUNDLES = new Set(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])
export const SELF_BUNDLES = new Set(['@dradai/dsh-web-updater'])

export function parseDumpConfig(text) {
  const rows = []
  let bundle = null
  let current = null
  for (const rawLine of String(text ?? '').split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (line.startsWith('# == ')) {
      current = null
      const part = line.slice(5).split(',')[0].trim()
      bundle = part.startsWith('/') || part.startsWith('~') ? null : part
      continue
    }
    const idMatch = /^- id:\s*(.+?)\s*$/.exec(line)
    if (idMatch) {
      current = { id: unquote(idMatch[1]), name: null, disabled: false, bundle }
      rows.push(current)
      continue
    }
    if (!current) continue
    const nameMatch = /^\s{2}name:\s*(.+?)\s*$/.exec(line)
    if (nameMatch) current.name = unquote(nameMatch[1])
    const disabledMatch = /^\s{2}disabled:\s*(.+?)\s*$/.exec(line)
    if (disabledMatch) current.disabled = unquote(disabledMatch[1]) === 'true'
  }
  return rows
}

function unquote(value) {
  const trimmed = String(value).trim()
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export function quoteYaml(value) {
  const text = String(value)
  return /^[A-Za-z0-9_./:@-]+$/.test(text) ? text : `'${text.replace(/'/g, "''")}'`
}

export function rowsToDisable(rows, skipBundles = new Set([...CORE_BUNDLES, ...SELF_BUNDLES])) {
  const seen = new Set()
  const result = []
  for (const row of rows) {
    if (!row.bundle || skipBundles.has(row.bundle) || row.disabled || !row.id) continue
    if (seen.has(row.id)) continue
    seen.add(row.id)
    result.push(row)
  }
  return result
}

export function hasDisabledOverride(patchText, id) {
  let found = false
  for (const line of String(patchText ?? '').split('\n')) {
    const match = /^- id:\s*(.+?)\s*$/.exec(line)
    if (match) found = unquote(match[1]) === id
    else if (found && /^\s{2}disabled:\s*true\s*$/.test(line)) return true
  }
  return false
}

export function buildDisableBlocks(rows, originalPatchText = '') {
  let text = String(originalPatchText ?? '')
  if (text !== '' && !text.endsWith('\n')) text += '\n'
  const blocks = []
  for (const row of rows) {
    if (hasDisabledOverride(text, row.id)) continue
    blocks.push(`${DISABLE_MARKER} ${quoteYaml(row.bundle ?? '')}\n- id: ${quoteYaml(row.id)}\n  disabled: true\n`)
  }
  return text + blocks.join('')
}

export function packageNameOf(name) {
  const value = String(name ?? '').trim()
  if (value.startsWith('@')) return value.split('/').slice(0, 2).join('/')
  return value.split('/')[0]
}

/**
 * Remove marker-owned disable blocks.
 * selector: null removes all our blocks; string matches bundle; { id } or { bundle } matches one row or a bundle.
 * Orphan marker lines left by host normalization are removed as well.
 */
export function stripDisableBlocks(patchText, selector = null) {
  const lines = String(patchText ?? '').split('\n')
  const kept = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.startsWith(DISABLE_MARKER)) {
      kept.push(line)
      i++
      continue
    }
    let j = i + 1
    while (j < lines.length && lines[j] === '') j++
    const idLine = j < lines.length && /^-\s/.test(lines[j]) ? lines[j] : null
    let k = idLine ? j + 1 : j
    while (k < lines.length && /^\s/.test(lines[k])) k++
    const blockLines = idLine ? lines.slice(j, k) : []
    const isOwnBlock = Boolean(idLine && /^-\s*id:/.test(idLine)
      && blockLines.some(entry => /^\s{2}disabled:\s*(?:true|false)\s*$/.test(entry)))
    const id = isOwnBlock ? unquote(idLine.replace(/^-\s*id:\s*/, '')) : null
    const targetBundle = unquote(line.slice(DISABLE_MARKER.length).trim())
    const remove = isOwnBlock && (
      selector === null
      || (typeof selector === 'string' && targetBundle === selector)
      || (typeof selector === 'object' && selector !== null && selector.id && id === selector.id)
      || (typeof selector === 'object' && selector !== null && selector.bundle && targetBundle === selector.bundle)
    )
    if (remove || !isOwnBlock) {
      i = k
      continue
    }
    kept.push(line)
    for (let m = j; m < k; m++) kept.push(lines[m])
    i = k
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n')
}