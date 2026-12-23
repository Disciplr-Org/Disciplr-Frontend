import { Suspense } from 'react'
import { Crown, Lock, Users } from 'lucide-react'
import Skeleton from '../../components/Skeleton'
import type { AnalyticsSeriesColors } from '../analyticsTheme'
import { Card, ChartSummary, ChartTitle, SectionTitle } from './AnalyticsPrimitives'
import { AnalyticsCharts, type AnalyticsChartProps } from './chartsIsland'
import { useT } from '../../i18n'
import { formatCurrency, formatNumber, formatPercent } from '../../utils/format'

const TEAM_MEMBERS = [
  { name: 'Alice', score: 94, vaults: 8 },
  { name: 'Bob', score: 78, vaults: 5 },
  { name: 'Carol', score: 88, vaults: 6 },
]

export function TeamAnalyticsSection({
  chartProps,
  seriesColors,
}: {
  chartProps: AnalyticsChartProps
  seriesColors: AnalyticsSeriesColors
}) {
  const t = useT()
  const orgSummary = [
    { label: t('analytics.team.totalMembers'), value: formatNumber(12) },
    { label: t('analytics.team.teamSuccessRate'), value: formatPercent(81) },
    {
      label: t('analytics.team.totalCapital'),
      value: t('analytics.vaultAnalytics.amountValue', {
        amount: formatCurrency(48200),
      }),
    },
    { label: t('analytics.team.activeVaults'), value: formatNumber(23) },
    {
      label: t('analytics.team.topPerformer'),
      value: t('analytics.team.topPerformerValue', {
        name: 'Alice',
        rate: formatPercent(94),
      }),
    },
  ]

  return (
    <div className="analytics-section analytics-section--tight">
      <SectionTitle>
        <span>{t('analytics.team.title')} </span>
        <span className="enterprise-badge">{t('analytics.team.enterpriseBadge')}</span>
      </SectionTitle>

      {/* Upgrade banner */}
      <div className="enterprise-banner">
        <Crown size={22} color={seriesColors.warning} className="enterprise-crown" />
        <div className="enterprise-body">
          <div className="enterprise-banner-title">{t('analytics.team.bannerTitle')}</div>
          <div className="enterprise-banner-text">{t('analytics.team.bannerText')}</div>
        </div>
        <button
          onClick={() =>
            window.open('mailto:sales@disciplr.app?subject=Enterprise%20Upgrade%20Inquiry', '_blank')
          }
          className="enterprise-upgrade-btn"
        >
          {t('analytics.team.upgrade')}
        </button>
      </div>

      {/* Blurred preview */}
      <div className="bench-grid bench-grid--team">
        {/* Lock overlay */}
        <div className="enterprise-lock-overlay">
          <div className="enterprise-lock">
            <Lock size={28} color={seriesColors.warning} className="enterprise-lock-icon" />
            <div className="enterprise-lock-title">{t('analytics.team.lockTitle')}</div>
            <div className="enterprise-lock-text">{t('analytics.team.lockText')}</div>
          </div>
        </div>

        {/* Team Members */}
        <Card className="analytics-card--dimmed" locked>
          <div className="member-head">
            <Users size={17} color="var(--muted)" />
            <span className="member-head-label">{t('analytics.team.members')}</span>
          </div>
          {TEAM_MEMBERS.map((member, i) => (
            <div key={i} className="member-row">
              <div className="member-left">
                <div className="member-avatar">{member.name[0]}</div>
                {member.name}
              </div>
              <div className="member-right">
                <div className="member-score an-text-success">
                  {formatPercent(member.score)}
                </div>
                <div className="member-vaults">
                  {t('analytics.team.vaultsCount', { count: member.vaults })}
                </div>
              </div>
            </div>
          ))}
        </Card>

        {/* Team Bar Chart */}
        <Card className="analytics-card--dimmed" locked>
          <ChartTitle>{t('analytics.team.successChart')}</ChartTitle>
          <ChartSummary>{t('analytics.team.successChartSummary')}</ChartSummary>
          <Suspense fallback={<Skeleton height={160} data-testid="chart-skeleton" />}>
            <AnalyticsCharts section="team" {...chartProps} />
          </Suspense>
        </Card>

        {/* Org Summary */}
        <Card className="analytics-card--dimmed" locked>
          <ChartTitle>{t('analytics.team.orgSummary')}</ChartTitle>
          <div className="org-summary">
            {orgSummary.map((item, i) => (
              <div key={i} className="org-row">
                <span className="an-text-muted">{item.label}</span>
                <span className="org-row-value">{item.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
