/**
 * api.ts
 *
 * Thin HTTP client for the Disciplr backend REST API.
 * Each function fetches once per session via a module-level cache map so the
 * rest of the page never blocks on a repeated call.
 */

const BASE_URL = import.meta.env.VITE_API_URL ?? ''

// ── Session-scoped promise cache ──────────────────────────────────────────────
// Stores the in-flight (or already-resolved) Promise so callers that run
// concurrently all await the same fetch rather than issuing duplicates.
const cache = new Map<string, Promise<unknown>>()

function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) {
    cache.set(key, fetcher())
  }
  return cache.get(key) as Promise<T>
}

/** Clear the session cache (exposed for tests). */
export function _clearApiCache(): void {
  cache.clear()
}

// ── /api/analytics/summary ────────────────────────────────────────────────────

/** Raw shape returned by GET /api/analytics/summary. */
interface RawAnalyticsSummary {
  avgSuccessRate?: unknown
  avgDurationDays?: unknown
  avgStreak?: unknown
  avgMilestonesPerMonth?: unknown
  generatedAt?: unknown
}

/** Validated platform benchmark values; any field absent when non-finite. */
export interface PlatformSummary {
  avgSuccessRate?: number
  avgDurationDays?: number
  avgStreak?: number
  avgMilestonesPerMonth?: number
  generatedAt?: string
}

export function parseAnalyticsSummary(raw: unknown): PlatformSummary {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as RawAnalyticsSummary

  function finite(v: unknown): number | undefined {
    const n = Number(v)
    return isFinite(n) ? n : undefined
  }

  const result: PlatformSummary = {}
  const sr = finite(r.avgSuccessRate)
  if (sr !== undefined) result.avgSuccessRate = sr
  const dur = finite(r.avgDurationDays)
  if (dur !== undefined) result.avgDurationDays = dur
  const streak = finite(r.avgStreak)
  if (streak !== undefined) result.avgStreak = streak
  const mph = finite(r.avgMilestonesPerMonth)
  if (mph !== undefined) result.avgMilestonesPerMonth = mph
  if (typeof r.generatedAt === 'string' && r.generatedAt) {
    result.generatedAt = r.generatedAt
  }
  return result
}

export async function apiAnalyticsSummary(): Promise<PlatformSummary> {
  return cached('analytics/summary', async () => {
    const res = await fetch(`${BASE_URL}/api/analytics/summary`)
    if (!res.ok) throw new Error(`analytics/summary: ${res.status}`)
    const json: unknown = await res.json()
    return parseAnalyticsSummary(json)
  })
}
