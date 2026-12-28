/** npm registry lookup for the newest DSH RC release. */
import { newestRc } from './semver.js'

export const DEFAULT_REGISTRIES = ['https://registry.npmjs.org', 'https://registry.npmmirror.com']

export function pickNewestRc(versions, currentVersion) {
  return newestRc(versions, currentVersion)
}

export async function fetchUpdateInfo({
  currentVersion,
  fetchImpl = globalThis.fetch,
  registries = DEFAULT_REGISTRIES,
  timeoutMs = 10000,
} = {}) {
  let lastError = null
  for (const registry of registries) {
    const url = `${registry.replace(/\/$/, '')}/@deepseek-ai/dsh`
    try {
      const response = await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const packument = await response.json()
      const versions = Object.keys(packument?.versions ?? {})
      const latest = pickNewestRc(versions, currentVersion)
      return {
        current: currentVersion,
        latest,
        hasUpdate: latest !== null,
        registry,
        checkedAt: new Date().toISOString(),
      }
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(`registry-unavailable: ${lastError?.message ?? 'no registry answered'}`)
}