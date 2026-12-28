import { useEffect, useState } from 'react'
import { apiAnalyticsSummary, type PlatformSummary } from '../services/api'
import { logger } from '../utils/logger'

export type PlatformBenchmarksState =
  | { status: 'loading' }
  | { status: 'ready'; summary: PlatformSummary }
  | { status: 'unavailable' }

export function usePlatformBenchmarks(): PlatformBenchmarksState {
  const [state, setState] = useState<PlatformBenchmarksState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    apiAnalyticsSummary()
      .then((summary) => {
        if (!cancelled) setState({ status: 'ready', summary })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          logger.warn('[BENCH_SUMMARY_FETCH_ERR] Platform summary unavailable', err)
          setState({ status: 'unavailable' })
        }
      })
    return () => { cancelled = true }
  }, [])

  return state
}
