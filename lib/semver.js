/** Minimal SemVer 2.0.0 parser, comparator and range matcher for DSH engines.dsh. */
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const PARTIAL_RE = /^(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?$/

export function parseVersion(value) {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  const match = VERSION_RE.exec(raw)
  if (!match) return null
  const prerelease = match[4] ? match[4].split('.') : []
  if (prerelease.some(id => id === '' || (/^\d+$/.test(id) && id.length > 1 && id.startsWith('0')))) return null
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease, raw }
}

function compareIdentifiers(a, b) {
  const an = /^\d+$/.test(a)
  const bn = /^\d+$/.test(b)
  if (an && bn) return Number(a) - Number(b)
  if (an) return -1
  if (bn) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

function compareMain(a, b) {
  return (a.major - b.major) || (a.minor - b.minor) || (a.patch - b.patch)
}

export function compareVersions(a, b) {
  const va = parseVersion(a)
  const vb = parseVersion(b)
  if (!va || !vb) throw new Error(`invalid semver: ${String(a)} or ${String(b)}`)
  const main = compareMain(va, vb)
  if (main !== 0) return main < 0 ? -1 : 1
  if (!va.prerelease.length && !vb.prerelease.length) return 0
  if (!va.prerelease.length) return 1
  if (!vb.prerelease.length) return -1
  const shared = Math.min(va.prerelease.length, vb.prerelease.length)
  for (let i = 0; i < shared; i++) {
    const diff = compareIdentifiers(va.prerelease[i], vb.prerelease[i])
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  return va.prerelease.length - vb.prerelease.length
}

function expandComparator(token) {
  const trimmed = token.trim()
  if (!trimmed || /^[*xX]$/.test(trimmed)) return { constraints: [], prerelease: null }
  const match = /^(>=|<=|>|<|=|\^|~)?\s*(.+)$/.exec(trimmed)
  if (!match) throw new Error(`invalid comparator: ${token}`)
  const op = match[1] || '='
  const raw = match[2].trim()
  const parts = PARTIAL_RE.exec(raw)
  if (!parts) throw new Error(`invalid comparator version: ${raw}`)
  const [, majorText, minorText, patchText, pre] = parts
  const isNum = (v) => typeof v === 'string' && /^\d+$/.test(v)
  const major = isNum(majorText) ? Number(majorText) : null
  const minor = isNum(minorText) ? Number(minorText) : null
  const patch = isNum(patchText) ? Number(patchText) : null
  const suffix = pre ? `-${pre}` : ''
  const preTuple = pre && major !== null && minor !== null && patch !== null
    ? { major, minor, patch } : null
  if (major === null) return { constraints: [], prerelease: null }
  if (op === '^') {
    let upper
    if (major === 0) {
      if (minor === 0) upper = patch === null ? '0.1.0-0' : `0.0.${patch + 1}-0`
      else upper = `0.${minor + 1}.0-0`
    } else upper = `${major + 1}.0.0-0`
    const min = `${major}.${minor ?? 0}.${patch ?? 0}${suffix}`
    return { constraints: [{ op: '>=', v: min }, { op: '<', v: upper }], prerelease: preTuple }
  }
  if (op === '~') {
    const upper = minor === null ? `${major + 1}.0.0-0` : `${major}.${minor + 1}.0-0`
    const min = `${major}.${minor ?? 0}.${patch ?? 0}${suffix}`
    return { constraints: [{ op: '>=', v: min }, { op: '<', v: upper }], prerelease: preTuple }
  }
  if (minor === null) {
    return { constraints: [{ op: '>=', v: `${major}.0.0` }, { op: '<', v: `${major + 1}.0.0-0` }], prerelease: null }
  }
  if (patch === null) {
    return { constraints: [{ op: '>=', v: `${major}.${minor}.0${suffix}` }, { op: '<', v: `${major}.${minor + 1}.0-0` }], prerelease: null }
  }
  return { constraints: [{ op, v: `${major}.${minor}.${patch}${suffix}` }], prerelease: preTuple }
}

export function satisfies(version, range) {
  const parsed = parseVersion(version)
  if (!parsed) return false
  if (typeof range !== 'string' || range.trim() === '' || range.includes('workspace:')) return false
  return range.split('||').some(branch => {
    const tokens = branch.trim().split(/\s+/).filter(Boolean)
    if (!tokens.length) return false
    const constraints = []
    const preTuples = []
    let i = 0
    while (i < tokens.length) {
      if (tokens[i + 1] === '-') {
        const left = expandComparator(`>=${tokens[i]}`)
        const right = expandComparator(`<=${tokens[i + 2]}`)
        constraints.push(...left.constraints, ...right.constraints)
        if (left.prerelease) preTuples.push(left.prerelease)
        if (right.prerelease) preTuples.push(right.prerelease)
        i += 3
      } else {
        const expanded = expandComparator(tokens[i])
        constraints.push(...expanded.constraints)
        if (expanded.prerelease) preTuples.push(expanded.prerelease)
        i++
      }
    }
    if (parsed.prerelease.length > 0 && !preTuples.some(tuple =>
      tuple.major === parsed.major && tuple.minor === parsed.minor && tuple.patch === parsed.patch)) return false
    return constraints.every(constraint => {
      const diff = compareVersions(version, constraint.v)
      if (constraint.op === '>=') return diff >= 0
      if (constraint.op === '>') return diff > 0
      if (constraint.op === '<=') return diff <= 0
      if (constraint.op === '<') return diff < 0
      if (constraint.op === '=') return diff === 0
      return false
    })
  })
}

export function newestRc(versions, current) {
  if (!parseVersion(current)) return null
  const candidates = (Array.isArray(versions) ? versions : [])
    .filter(v => typeof v === 'string' && /-(?:rc|RC)\.\d+$/.test(v) && parseVersion(v) !== null && compareVersions(v, current) > 0)
    .sort((a, b) => compareVersions(b, a))
  return candidates[0] ?? null
}