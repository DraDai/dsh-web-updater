/** Parse DSH dump-config and manage marker-based disabled overrides in cordis.patch.yml. */
export const DISABLE_MARKER = '# dsh-web-updater:disabled'
export const CORE_BUNDLES = new Set(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'])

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

export function rowsToDisable(rows, coreBundles = CORE_BUNDLES) {
  const seen = new Set()
  const result = []
  for (const row of rows) {
    if (!row.bundle || coreBundles.has(row.bundle) || row.disabled || !row.id) continue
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

export function stripDisableBlocks(patchText, bundle = null) {
  const lines = String(patchText ?? '').split('\n')
  const kept = []
  let skip = false
  for (const line of lines) {
    if (line.startsWith(DISABLE_MARKER)) {
      const target = unquote(line.slice(DISABLE_MARKER.length).trim())
      skip = bundle === null || target === bundle
      if (!skip) kept.push(line)
      continue
    }
    if (skip) {
      if (/^-\s/.test(line) || /^\s/.test(line)) continue
      if (line === '') { skip = false; kept.push(line); continue }
      skip = false
    }
    kept.push(line)
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n')
}