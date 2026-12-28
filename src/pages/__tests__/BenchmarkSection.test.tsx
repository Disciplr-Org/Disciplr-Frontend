import React, { Suspense } from 'react'
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { computeBenchmarkData } from '../analyticsData'
import { _clearApiCache } from '../../services/api'

// ── Browser API stubs ────────────────────────────────────────────────────────

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
})

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AreaChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Area: () => null, Bar: () => null, Pie: () => null, Cell: () => null,
  XAxis: () => null, YAxis: () => null, CartesianGrid: () => null,
  Tooltip: () => null, Legend: () => null,
  LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Line: () => null,
}))

vi.mock('jspdf', () => ({
  default: class { text() {} save() {} addImage() {} rect() {} line() {}
    setFillColor() {} setTextColor() {} setFontSize() {} setFont() {}
    setDrawColor() {} setLineWidth() {} },
}))

vi.mock('../../context/WalletContext', () => ({
  WalletProvider: ({ children }: any) => <>{children}</>,
  useWallet: () => ({ address: null, network: null, balance: null, isConnecting: false, error: null, connect: async () => {}, disconnect: () => {}, checkConnection: async () => {} }),
}))

vi.mock('../../context/ThemeContext', () => ({
  ThemeProvider: ({ children }: any) => <>{children}</>,
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}))

afterEach(() => {
  vi.restoreAllMocks()
  _clearApiCache()
})

// ── computeBenchmarkData — pure unit tests ────────────────────────────────────

describe('computeBenchmarkData()', () => {
  const baseKpis = { averageSuccessRate: 80, totalMilestones: 10, streak: 5, avgDuration: 20 }

  it('returns platform: undefined for every row when no platform arg supplied', () => {
    const rows = computeBenchmarkData(baseKpis)
    for (const row of rows) {
      expect(row.platform).toBeUndefined()
    }
  })

  it('populates platform fields from the platform arg', () => {
    const rows = computeBenchmarkData(baseKpis, {
      avgSuccessRate: 68, avgDurationDays: 14, avgStreak: 3, avgMilestonesPerMonth: 5,
    })
    expect(rows[0]).toMatchObject({ metric: 'Success Rate',  platform: 68 })
    expect(rows[1]).toMatchObject({ metric: 'Avg Duration',  platform: 14 })
    expect(rows[2]).toMatchObject({ metric: 'Streak',        platform: 3  })
    expect(rows[3]).toMatchObject({ metric: 'Milestones/mo', platform: 5  })
  })

  it('leaves a row platform undefined when that field is absent from the arg', () => {
    const rows = computeBenchmarkData(baseKpis, { avgSuccessRate: 68 })
    expect(rows[0].platform).toBe(68)
    expect(rows[1].platform).toBeUndefined()
    expect(rows[2].platform).toBeUndefined()
    expect(rows[3].platform).toBeUndefined()
  })

  it('rounds you value for Success Rate', () => {
    const rows = computeBenchmarkData({ averageSuccessRate: 72.7, totalMilestones: 0 })
    expect(rows[0].you).toBe(73)
  })

  it('carries units on each row', () => {
    const rows = computeBenchmarkData(baseKpis)
    expect(rows[0].unit).toBe('%')
    expect(rows[1].unit).toBe('d')
    expect(rows[2].unit).toBe('')
    expect(rows[3].unit).toBe('')
  })
})

// ── BenchmarkSection integration — full Analytics page ───────────────────────


describe('BenchmarkSection — valid platform summary', () => {
  it('renders platform bars and arrows when API returns a full summary', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        avgSuccessRate: 68,
        avgDurationDays: 14,
        avgStreak: 3,
        avgMilestonesPerMonth: 5,
        generatedAt: '2026-12-01T00:00:00Z',
      }),
    }))

    const { default: Analytics } = await import('../Analytics')
    render(<MemoryRouter><Analytics /></MemoryRouter>)

    await waitFor(() => expect(screen.getByText('Analytics')).toBeInTheDocument(), { timeout: 5000 })
    await waitFor(() => expect(screen.getAllByText('Platform avg').length).toBeGreaterThan(0), { timeout: 3000 })

    expect(screen.queryByTestId('bench-unavailable')).not.toBeInTheDocument()
    expect(screen.getByText(/Platform data as of/)).toBeInTheDocument()
  })
})

describe('BenchmarkSection — NaN field in summary', () => {
  it('hides the platform bar only for the metric with NaN, shows others', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        avgSuccessRate: NaN,
        avgDurationDays: 14,
        avgStreak: 3,
        avgMilestonesPerMonth: 5,
      }),
    }))

    const { default: Analytics } = await import('../Analytics')
    render(<MemoryRouter><Analytics /></MemoryRouter>)

    await waitFor(() => expect(screen.getByText('Analytics')).toBeInTheDocument(), { timeout: 5000 })
    await waitFor(() => expect(screen.getAllByText('Platform avg').length).toBeGreaterThan(0), { timeout: 3000 })

    // Three platform bars should be present (duration, streak, milestones) — not four
    expect(screen.getAllByText('Platform avg')).toHaveLength(3)
  })
})

describe('BenchmarkSection — fetch fails', () => {
  it('shows "Platform average unavailable" and no platform bars', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')))

    const { default: Analytics } = await import('../Analytics')
    render(<MemoryRouter><Analytics /></MemoryRouter>)

    await waitFor(() => expect(screen.getByText('Analytics')).toBeInTheDocument(), { timeout: 5000 })
    await waitFor(() => expect(screen.getByTestId('bench-unavailable')).toBeInTheDocument(), { timeout: 3000 })

    expect(screen.getByText('Platform average unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Platform avg')).not.toBeInTheDocument()
    expect(screen.queryByText(/Platform data as of/)).not.toBeInTheDocument()
  })
})
