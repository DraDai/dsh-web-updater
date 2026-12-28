/** DSH plugin compatibility: engines.dsh first, then @deepseek-ai/dsh* peerDependencies. */
import { satisfies } from './semver.js'

const DSH_PEER = /^@deepseek-ai\/dsh(?:-|$)/

export function pluginCompatibility(manifest, targetVersion) {
  if (!manifest || typeof manifest !== 'object') {
    return { compatible: true, requirement: null, source: 'missing-manifest' }
  }
  const engines = manifest.engines
  if (engines && typeof engines === 'object' && typeof engines.dsh === 'string') {
    const requirement = engines.dsh.trim()
    return {
      compatible: satisfies(targetVersion, requirement),
      requirement,
      source: 'engines.dsh',
    }
  }
  if (engines && typeof engines === 'object' && engines.dsh !== undefined) {
    return { compatible: false, requirement: String(engines.dsh), source: 'engines.dsh' }
  }
  const peers = manifest.peerDependencies
  if (peers && typeof peers === 'object') {
    for (const [name, range] of Object.entries(peers)) {
      if (!DSH_PEER.test(name)) continue
      if (typeof range === 'string' && range.startsWith('workspace:')) continue
      if (typeof range !== 'string' || !satisfies(targetVersion, range)) {
        return {
          compatible: false,
          requirement: `${name}: ${String(range)}`,
          source: 'peerDependencies',
        }
      }
    }
  }
  return { compatible: true, requirement: null, source: 'none' }
}