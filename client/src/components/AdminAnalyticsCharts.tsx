import { useId, useMemo, useState } from 'react'
import type {
  AdminMonitoringAnalytics,
  AdminOverview,
  VisitorAnalytics,
} from '../types/admin'
import './AnalyticsCharts.css'

function formatShortDate(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`)
  if (Number.isNaN(date.getTime())) {
    return dateKey
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

export function AdminVisitorAnalyticsChart({
  analytics,
}: {
  analytics: VisitorAnalytics
}) {
  const areaGradientId = useId()
  const [mode, setMode] = useState<'combo' | 'trend'>('combo')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const summary = useMemo(() => {
    const daysCount = Math.max(1, analytics.daily.length)
    const avgViews = Math.round(analytics.pageViews / daysCount)
    const peak = analytics.daily.reduce(
      (best, day) => (day.pageViews > best.pageViews ? day : best),
      analytics.daily[0] ?? { date: '', pageViews: 0, visitors: 0 },
    )
    const viewsPerSession =
      analytics.uniqueVisitors > 0
        ? (analytics.pageViews / analytics.uniqueVisitors).toFixed(1)
        : '0.0'

    return { avgViews, peak, viewsPerSession }
  }, [analytics])

  const width = 640
  const height = 220
  const padLeft = 40
  const padRight = 16
  const padTop = 18
  const padBottom = 30
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom

  const maxViews = Math.max(
    4,
    ...analytics.daily.map((day) => Math.max(day.pageViews, day.visitors)),
  )
  const yTicks = [0, Math.round(maxViews / 2), maxViews]

  const slotWidth = plotWidth / Math.max(1, analytics.daily.length)
  const barWidth = Math.min(24, Math.max(8, slotWidth * 0.56))

  const points = analytics.daily.map((day, index) => {
    const cx = padLeft + slotWidth * index + slotWidth / 2
    const yViews = padTop + plotHeight - (day.pageViews / maxViews) * plotHeight
    const yVisitors = padTop + plotHeight - (day.visitors / maxViews) * plotHeight
    return { cx, yViews, yVisitors, day }
  })

  const viewsLine = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.yViews.toFixed(1)}`)
    .join(' ')
  const viewsArea =
    points.length > 0
      ? `${viewsLine} L ${points[points.length - 1].cx.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${points[0].cx.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : ''
  const visitorsLine = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.yVisitors.toFixed(1)}`)
    .join(' ')

  const highlighted =
    activeIndex !== null && points[activeIndex]
      ? points[activeIndex]
      : points[points.length - 1] ?? null

  const labelStep = analytics.daily.length > 16 ? 4 : analytics.daily.length > 10 ? 2 : 1

  return (
    <section className="analytics-card" aria-labelledby="traffic-chart-title">
      <div className="analytics-card-header">
        <div>
          <h2 className="analytics-card-title" id="traffic-chart-title">
            Visitor activity &amp; traffic trend
          </h2>
          <p className="analytics-card-subtitle">
            Daily page views compared with unique anonymous sessions
          </p>
        </div>

        <div className="analytics-controls">
          <div className="analytics-segmented" role="group" aria-label="Chart display mode">
            <button
              type="button"
              aria-pressed={mode === 'combo'}
              onClick={() => setMode('combo')}
            >
              Bars
            </button>
            <button
              type="button"
              aria-pressed={mode === 'trend'}
              onClick={() => setMode('trend')}
            >
              Trend
            </button>
          </div>
          <span className="admin-period-label">Last {analytics.days} days</span>
        </div>
      </div>

      <div className="analytics-kpi-strip">
        <div className="analytics-kpi-pill">
          <span>Page views</span>
          <strong>{analytics.pageViews.toLocaleString()}</strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>Unique sessions</span>
          <strong>{analytics.uniqueVisitors.toLocaleString()}</strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>Daily avg</span>
          <strong>{summary.avgViews.toLocaleString()}</strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>Views / session</span>
          <strong>{summary.viewsPerSession}</strong>
        </div>
      </div>

      {highlighted && (
        <div className="analytics-inspector" aria-live="polite">
          <div className="analytics-inspector-main">
            <strong>{formatShortDate(highlighted.day.date)}</strong>
            <span className="analytics-status-chip analytics-status-chip--success">
              {highlighted.day.pageViews.toLocaleString()} views
            </span>
          </div>
          <span className="analytics-inspector-meta">
            {highlighted.day.visitors.toLocaleString()} unique sessions
          </span>
        </div>
      )}

      <div className="analytics-svg-wrap">
        <svg
          className="analytics-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Daily page views and unique visitors chart"
          onMouseLeave={() => setActiveIndex(null)}
        >
          <defs>
            <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0c8b7c" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0c8b7c" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tick) => {
            const y = padTop + plotHeight - (tick / maxViews) * plotHeight
            return (
              <g key={tick}>
                <line
                  className="analytics-grid-line"
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                />
                <text
                  className="analytics-axis-label"
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                >
                  {tick}
                </text>
              </g>
            )
          })}

          {mode === 'combo' ? (
            <>
              {points.map(({ cx, yViews, day }) => {
                const barHeight = Math.max(
                  day.pageViews > 0 ? 4 : 2,
                  padTop + plotHeight - yViews,
                )
                const isSelected = highlighted?.day.date === day.date
                return (
                  <rect
                    key={day.date}
                    x={cx - barWidth / 2}
                    y={padTop + plotHeight - barHeight}
                    width={barWidth}
                    height={barHeight}
                    rx={4}
                    fill={isSelected ? '#14b8a6' : '#0c8b7c'}
                    fillOpacity={day.pageViews > 0 ? 0.9 : 0.22}
                  />
                )
              })}
              {points.length > 1 && (
                <path
                  d={visitorsLine}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map(({ cx, yVisitors, day }) => (
                <circle
                  key={`v-${day.date}`}
                  cx={cx}
                  cy={yVisitors}
                  r={highlighted?.day.date === day.date ? 4.5 : 2.8}
                  fill="#3b82f6"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              ))}
            </>
          ) : (
            <>
              {points.length > 1 && (
                <>
                  <path d={viewsArea} fill={`url(#${areaGradientId})`} />
                  <path
                    d={viewsLine}
                    fill="none"
                    stroke="#0c8b7c"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={visitorsLine}
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}
              {points.map(({ cx, yViews, day }) => (
                <circle
                  key={`t-${day.date}`}
                  cx={cx}
                  cy={yViews}
                  r={highlighted?.day.date === day.date ? 4.5 : 2.8}
                  fill="#0c8b7c"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              ))}
            </>
          )}

          {points.map(({ cx, day }, index) => (
            <g key={`hit-${day.date}`}>
              {index % labelStep === 0 && (
                <text
                  className="analytics-axis-label"
                  x={cx}
                  y={height - 8}
                  textAnchor="middle"
                >
                  {formatShortDate(day.date)}
                </text>
              )}
              <rect
                x={padLeft + slotWidth * index}
                y={padTop}
                width={slotWidth}
                height={plotHeight}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                tabIndex={0}
                aria-label={`${formatShortDate(day.date)}: ${day.pageViews} page views, ${day.visitors} unique sessions`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
              />
            </g>
          ))}
        </svg>
      </div>

      <div className="analytics-chart-legend-row">
        <div className="analytics-chart-legend-items">
          <span>
            <i
              className="analytics-chart-legend-swatch"
              style={{ background: '#0c8b7c' }}
            />
            Page views
          </span>
          <span>
            <i
              className="analytics-chart-legend-swatch"
              style={{ background: '#3b82f6' }}
            />
            Unique sessions
          </span>
        </div>
        <span>
          Peak: {summary.peak.pageViews.toLocaleString()} views on{' '}
          {summary.peak.date ? formatShortDate(summary.peak.date) : '—'}
        </span>
      </div>
    </section>
  )
}

export function AdminPlatformChecksChart({
  monitoring,
}: {
  monitoring: AdminMonitoringAnalytics
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const width = 640
  const height = 220
  const padLeft = 44
  const padRight = 16
  const padTop = 18
  const padBottom = 30
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom

  const maxChecks = Math.max(4, ...monitoring.dailyChecks.map((day) => day.total))
  const yTicks = [0, Math.round(maxChecks / 2), maxChecks]
  const slotWidth = plotWidth / Math.max(1, monitoring.dailyChecks.length)
  const barWidth = Math.min(24, Math.max(10, slotWidth * 0.56))

  const highlighted =
    activeIndex !== null && monitoring.dailyChecks[activeIndex]
      ? monitoring.dailyChecks[activeIndex]
      : monitoring.dailyChecks[monitoring.dailyChecks.length - 1] ?? null

  const labelStep = monitoring.dailyChecks.length > 10 ? 2 : 1

  return (
    <section className="analytics-card" aria-labelledby="platform-checks-chart-title">
      <div className="analytics-card-header">
        <div>
          <h2 className="analytics-card-title" id="platform-checks-chart-title">
            Platform check volume &amp; outcomes
          </h2>
          <p className="analytics-card-subtitle">
            Daily scheduled and manual HTTP checks across all workspaces
          </p>
        </div>
        <span className="admin-period-label">Last {monitoring.days} days</span>
      </div>

      <div className="analytics-kpi-strip">
        <div className="analytics-kpi-pill">
          <span>All-time checks</span>
          <strong>{monitoring.totalChecks.toLocaleString()}</strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>24h checks</span>
          <strong>{monitoring.checks24h.toLocaleString()}</strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>24h pass rate</span>
          <strong>
            {monitoring.checks24h > 0 ? `${monitoring.uptime24h}%` : '—'}
          </strong>
        </div>
        <div className="analytics-kpi-pill">
          <span>24h avg latency</span>
          <strong>
            {monitoring.averageResponseTime24h !== null
              ? `${monitoring.averageResponseTime24h.toLocaleString()} ms`
              : '—'}
          </strong>
        </div>
      </div>

      {highlighted && (
        <div className="analytics-inspector" aria-live="polite">
          <div className="analytics-inspector-main">
            <strong>{formatShortDate(highlighted.date)}</strong>
            <span className="analytics-status-chip analytics-status-chip--success">
              {highlighted.success.toLocaleString()} passed
            </span>
            {highlighted.failed > 0 && (
              <span className="analytics-status-chip analytics-status-chip--failed">
                {highlighted.failed.toLocaleString()} failed
              </span>
            )}
          </div>
          <span className="analytics-inspector-meta">
            {highlighted.total.toLocaleString()} total ·{' '}
            {highlighted.avgResponseTime !== null
              ? `${highlighted.avgResponseTime.toLocaleString()} ms avg`
              : 'No latency'}
          </span>
        </div>
      )}

      <div className="analytics-svg-wrap">
        <svg
          className="analytics-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Platform daily HTTP checks chart"
          onMouseLeave={() => setActiveIndex(null)}
        >
          {yTicks.map((tick) => {
            const y = padTop + plotHeight - (tick / maxChecks) * plotHeight
            return (
              <g key={tick}>
                <line
                  className="analytics-grid-line"
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                />
                <text
                  className="analytics-axis-label"
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                >
                  {tick}
                </text>
              </g>
            )
          })}

          {monitoring.dailyChecks.map((day, index) => {
            const cx = padLeft + slotWidth * index + slotWidth / 2
            const totalHeight =
              day.total > 0 ? Math.max(4, (day.total / maxChecks) * plotHeight) : 2
            const successHeight =
              day.total > 0 ? (day.success / day.total) * totalHeight : 0
            const failedHeight = Math.max(0, totalHeight - successHeight)
            const baseBottom = padTop + plotHeight
            const isSelected = highlighted?.date === day.date

            return (
              <g key={day.date}>
                {day.total === 0 ? (
                  <rect
                    x={cx - barWidth / 2}
                    y={baseBottom - 2}
                    width={barWidth}
                    height={2}
                    rx={1}
                    fill="var(--chart-grid)"
                  />
                ) : (
                  <>
                    <rect
                      x={cx - barWidth / 2}
                      y={baseBottom - successHeight}
                      width={barWidth}
                      height={successHeight}
                      rx={failedHeight > 0 ? 0 : 4}
                      fill={isSelected ? '#14b8a6' : '#10b981'}
                    />
                    {failedHeight > 0 && (
                      <rect
                        x={cx - barWidth / 2}
                        y={baseBottom - totalHeight}
                        width={barWidth}
                        height={failedHeight}
                        rx={3}
                        fill="#ef4444"
                      />
                    )}
                  </>
                )}

                {index % labelStep === 0 && (
                  <text
                    className="analytics-axis-label"
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                  >
                    {formatShortDate(day.date)}
                  </text>
                )}

                <rect
                  x={padLeft + slotWidth * index}
                  y={padTop}
                  width={slotWidth}
                  height={plotHeight}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  tabIndex={0}
                  aria-label={`${formatShortDate(day.date)}: ${day.success} passed, ${day.failed} failed`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                />
              </g>
            )
          })}
        </svg>
      </div>

      <div className="analytics-chart-legend-row">
        <div className="analytics-chart-legend-items">
          <span>
            <i
              className="analytics-chart-legend-swatch"
              style={{ background: '#10b981' }}
            />
            Successful ({monitoring.statusBreakdown.success.toLocaleString()})
          </span>
          <span>
            <i
              className="analytics-chart-legend-swatch"
              style={{ background: '#ef4444' }}
            />
            Failed ({monitoring.statusBreakdown.failed.toLocaleString()})
          </span>
          <span>
            Timeout: {monitoring.statusBreakdown.timeout.toLocaleString()}
          </span>
          <span>
            Error: {monitoring.statusBreakdown.error.toLocaleString()}
          </span>
        </div>
      </div>
    </section>
  )
}

export function AdminFleetBreakdown({
  overview,
  monitoring,
}: {
  overview: AdminOverview
  monitoring: AdminMonitoringAnalytics
}) {
  const unknownServices = Math.max(
    0,
    overview.totalServices -
      overview.onlineServices -
      overview.offlineServices -
      overview.disabledServices,
  )
  const fleetSegments = [
    { label: 'Online', count: overview.onlineServices, color: '#10b981' },
    { label: 'Offline', count: overview.offlineServices, color: '#ef4444' },
    { label: 'Disabled', count: overview.disabledServices, color: '#94a3b8' },
    { label: 'Pending', count: unknownServices, color: '#f59e0b' },
  ]

  const radius = 48
  const circumference = 2 * Math.PI * radius
  const segmentArcs = fleetSegments.reduce<
    Array<{ label: string; count: number; color: string; dash: number; offset: number }>
  >((acc, seg) => {
    const previousOffset = acc.reduce((sum, item) => sum + item.dash, 0)
    const dash =
      overview.totalServices > 0
        ? (seg.count / overview.totalServices) * circumference
        : 0
    acc.push({
      ...seg,
      dash,
      offset: -previousOffset,
    })
    return acc
  }, [])

  const healthyPct =
    overview.totalServices > 0
      ? Math.round((overview.onlineServices / overview.totalServices) * 100)
      : 0

  const maxProviderCount = Math.max(
    1,
    ...monitoring.providerBreakdown.map((item) => item.total),
  )

  return (
    <div className="analytics-grid analytics-grid--two">
      <section className="analytics-card" aria-labelledby="admin-fleet-health-title">
        <div className="analytics-card-header">
          <div>
            <h2 className="analytics-card-title" id="admin-fleet-health-title">
              Platform fleet &amp; account status
            </h2>
            <p className="analytics-card-subtitle">
              Service health distribution and account access mix
            </p>
          </div>
        </div>

        <div className="analytics-donut-layout">
          <div className="analytics-donut-wrap">
            <svg viewBox="0 0 120 120" role="img" aria-label="Platform service health distribution">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="var(--chart-grid)"
                strokeWidth="14"
              />
              {overview.totalServices > 0 &&
                segmentArcs.map(
                  (seg) =>
                    seg.dash > 0 && (
                      <circle
                        key={seg.label}
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="14"
                        strokeDasharray={`${seg.dash} ${circumference}`}
                        strokeDashoffset={seg.offset}
                      />
                    ),
                )}
            </svg>
            <div className="analytics-donut-center">
              <strong>{overview.totalServices > 0 ? `${healthyPct}%` : '—'}</strong>
              <span>{overview.totalServices} total</span>
            </div>
          </div>

          <ul className="analytics-legend-list">
            {fleetSegments.map((seg) => (
              <li className="analytics-legend-item" key={seg.label}>
                <span
                  className="analytics-legend-dot"
                  style={{ background: seg.color }}
                />
                <span className="analytics-legend-label">{seg.label}</span>
                <span className="analytics-legend-value">{seg.count}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="analytics-reliability-box">
          <div className="analytics-reliability-head">
            <span>Active user accounts</span>
            <strong>
              {overview.activeUsers} / {overview.totalUsers}
            </strong>
          </div>
          <div className="analytics-stacked-track">
            {overview.totalUsers > 0 && (
              <>
                <div
                  className="analytics-stacked-fill--success"
                  style={{
                    width: `${(overview.activeUsers / overview.totalUsers) * 100}%`,
                  }}
                />
                <div
                  className="analytics-stacked-fill--failed"
                  style={{
                    width: `${((overview.totalUsers - overview.activeUsers) / overview.totalUsers) * 100}%`,
                  }}
                />
              </>
            )}
          </div>
        </div>
      </section>

      <section className="analytics-card" aria-labelledby="admin-provider-title">
        <div className="analytics-card-header">
          <div>
            <h2 className="analytics-card-title" id="admin-provider-title">
              Services by hosting provider
            </h2>
            <p className="analytics-card-subtitle">
              Distribution of configured targets across providers
            </p>
          </div>
          <span className="analytics-kpi-pill">
            <span>Providers</span>
            <strong>{monitoring.providerBreakdown.length}</strong>
          </span>
        </div>

        {monitoring.providerBreakdown.length === 0 ? (
          <div className="analytics-empty-chart">
            No services registered yet across customer workspaces.
          </div>
        ) : (
          <div className="analytics-bar-list">
            {monitoring.providerBreakdown.map((item) => {
              const barWidth = Math.max(
                8,
                Math.round((item.total / maxProviderCount) * 100),
              )
              return (
                <div className="analytics-bar-row" key={item.provider}>
                  <div className="analytics-bar-meta">
                    <span
                      className="analytics-bar-name"
                      style={{ textTransform: 'capitalize' }}
                    >
                      {item.provider}
                    </span>
                    <span className="analytics-bar-numbers">
                      <span>{item.online} online</span>
                      {item.offline > 0 && <span>{item.offline} offline</span>}
                      <strong>{item.total}</strong>
                    </span>
                  </div>
                  <div className="analytics-bar-track">
                    <div
                      className="analytics-bar-fill analytics-bar-fill--blue"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
