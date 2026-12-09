import { useId, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type {
  DashboardActivityItem,
  DashboardStats,
  DashboardSummary,
} from '../types/dashboard'
import './AnalyticsCharts.css'

interface DashboardAnalyticsChartsProps {
  summary: DashboardSummary
  stats: DashboardStats
  activity: DashboardActivityItem[]
}

interface LatencyPoint {
  id: string
  serviceName: string
  responseTime: number
  status: DashboardActivityItem['status']
  statusCode: number | null
  checkedAt: string
}

interface ServiceMetricAggregate {
  serviceId: string
  serviceName: string
  checks: number
  passed: number
  avgResponseTime: number | null
  latestStatus: DashboardActivityItem['status']
}

function formatShortTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown time'
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function computePercentile(sorted: number[], percentile: number): number {
  if (sorted.length === 0) {
    return 0
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1),
  )
  return sorted[index]
}

function ResponseLatencyCard({
  activity,
}: {
  activity: DashboardActivityItem[]
}) {
  const gradientId = useId()
  const [selectedServiceId, setSelectedServiceId] = useState<string>('all')
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const servicesInActivity = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of activity) {
      if (!map.has(item.serviceId)) {
        map.set(item.serviceId, item.serviceName)
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
  }, [activity])

  const points: LatencyPoint[] = useMemo(() => {
    const filtered = activity
      .filter(
        (item): item is DashboardActivityItem & { responseTime: number } =>
          item.responseTime !== null &&
          (selectedServiceId === 'all' || item.serviceId === selectedServiceId),
      )
      .slice(0, 36)
      .reverse()

    return filtered.map((item) => ({
      id: item.id,
      serviceName: item.serviceName,
      responseTime: item.responseTime,
      status: item.status,
      statusCode: item.statusCode,
      checkedAt: item.checkedAt,
    }))
  }, [activity, selectedServiceId])

  const latencySummary = useMemo(() => {
    if (points.length === 0) {
      return null
    }
    const values = points.map((p) => p.responseTime)
    const sorted = [...values].sort((a, b) => a - b)
    const sum = values.reduce((acc, value) => acc + value, 0)
    return {
      latest: values[values.length - 1],
      avg: Math.round(sum / values.length),
      p95: Math.round(computePercentile(sorted, 95)),
      max: sorted[sorted.length - 1],
      min: sorted[0],
    }
  }, [points])

  const width = 620
  const height = 200
  const padLeft = 44
  const padRight = 16
  const padTop = 16
  const padBottom = 28
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom

  const maxValue = Math.max(50, latencySummary?.max ?? 100)
  const yTicks = [0, Math.round(maxValue / 2), maxValue]

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (index / (points.length - 1)) * plotWidth
    const y = padTop + plotHeight - (point.responseTime / maxValue) * plotHeight
    return { x, y, point }
  })

  const linePath = coords
    .map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`)
    .join(' ')

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`
      : ''

  const highlighted =
    activeIndex !== null && coords[activeIndex]
      ? coords[activeIndex]
      : coords[coords.length - 1] ?? null

  return (
    <article className="analytics-card" aria-labelledby="latency-trend-title">
      <div className="analytics-card-header">
        <div>
          <h3 className="analytics-card-title" id="latency-trend-title">
            Response latency trend
          </h3>
          <p className="analytics-card-subtitle">
            Measured HTTP response times across your most recent checks
          </p>
        </div>

        <div className="analytics-controls">
          {servicesInActivity.length > 1 && (
            <select
              className="analytics-select"
              aria-label="Filter latency chart by service"
              value={selectedServiceId}
              onChange={(event) => {
                setSelectedServiceId(event.target.value)
                setActiveIndex(null)
              }}
            >
              <option value="all">All services ({servicesInActivity.length})</option>
              {servicesInActivity.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {latencySummary && (
        <div className="analytics-kpi-strip" aria-label="Latency summary">
          <div className="analytics-kpi-pill">
            <span>Latest</span>
            <strong>{latencySummary.latest.toLocaleString()} ms</strong>
          </div>
          <div className="analytics-kpi-pill">
            <span>Avg</span>
            <strong>{latencySummary.avg.toLocaleString()} ms</strong>
          </div>
          <div className="analytics-kpi-pill">
            <span>P95</span>
            <strong>{latencySummary.p95.toLocaleString()} ms</strong>
          </div>
          <div className="analytics-kpi-pill">
            <span>Peak</span>
            <strong>{latencySummary.max.toLocaleString()} ms</strong>
          </div>
        </div>
      )}

      {highlighted && (
        <div className="analytics-inspector" aria-live="polite">
          <div className="analytics-inspector-main">
            <strong>{highlighted.point.serviceName}</strong>
            <span
              className={`analytics-status-chip analytics-status-chip--${highlighted.point.status}`}
            >
              {highlighted.point.status}
              {highlighted.point.statusCode !== null
                ? ` · ${highlighted.point.statusCode}`
                : ''}
            </span>
          </div>
          <span className="analytics-inspector-meta">
            {highlighted.point.responseTime.toLocaleString()} ms ·{' '}
            {formatShortTime(highlighted.point.checkedAt)}
          </span>
        </div>
      )}

      {coords.length === 0 ? (
        <div className="analytics-empty-chart">
          No response-time measurements recorded yet. Latency points will appear here once checks run.
        </div>
      ) : (
        <div className="analytics-svg-wrap">
          <svg
            className="analytics-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Response latency line chart"
            onMouseLeave={() => setActiveIndex(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0c8b7c" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0c8b7c" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yTicks.map((tick) => {
              const y = padTop + plotHeight - (tick / maxValue) * plotHeight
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
                    {tick}ms
                  </text>
                </g>
              )
            })}

            {coords.length > 1 && (
              <>
                <path d={areaPath} fill={`url(#${gradientId})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#0c8b7c"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}

            {highlighted && (
              <line
                x1={highlighted.x}
                y1={padTop}
                x2={highlighted.x}
                y2={padTop + plotHeight}
                stroke="#0c8b7c"
                strokeOpacity="0.35"
                strokeDasharray="3 3"
              />
            )}

            {coords.map(({ x, y, point }, index) => {
              const isHealthy = point.status === 'success'
              const isSelected = highlighted?.point.id === point.id
              return (
                <g key={point.id}>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 5 : 3}
                    fill={isHealthy ? '#10b981' : '#ef4444'}
                    stroke="#ffffff"
                    strokeWidth={isSelected ? 2 : 1.5}
                  />
                  <circle
                    className="analytics-point-hit"
                    cx={x}
                    cy={y}
                    r={11}
                    tabIndex={0}
                    aria-label={`${point.serviceName}: ${point.responseTime} ms (${point.status})`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onFocus={() => setActiveIndex(index)}
                  />
                </g>
              )
            })}

            <text
              className="analytics-axis-label"
              x={padLeft}
              y={height - 6}
              textAnchor="start"
            >
              {formatShortTime(coords[0].point.checkedAt)}
            </text>
            {coords.length > 1 && (
              <text
                className="analytics-axis-label"
                x={width - padRight}
                y={height - 6}
                textAnchor="end"
              >
                {formatShortTime(coords[coords.length - 1].point.checkedAt)}
              </text>
            )}
          </svg>
        </div>
      )}
    </article>
  )
}

function HealthDistributionCard({
  summary,
  stats,
  activity,
}: {
  summary: DashboardSummary
  stats: DashboardStats
  activity: DashboardActivityItem[]
}) {
  const online = summary.onlineServices ?? 0
  const offline = summary.offlineServices ?? 0
  const disabled = summary.disabledServices ?? 0
  const unknown = summary.unknownServices ?? 0
  const total = Math.max(0, summary.totalServices ?? online + offline + disabled + unknown)

  const segments = [
    { label: 'Online', count: online, color: '#10b981' },
    { label: 'Offline', count: offline, color: '#ef4444' },
    { label: 'Disabled', count: disabled, color: '#94a3b8' },
    { label: 'Pending', count: unknown, color: '#f59e0b' },
  ]

  const radius = 48
  const circumference = 2 * Math.PI * radius
  const segmentArcs = segments.reduce<
    Array<{ label: string; count: number; color: string; dash: number; offset: number }>
  >((acc, seg) => {
    const previousOffset = acc.reduce((sum, item) => sum + item.dash, 0)
    const dash = total > 0 ? (seg.count / total) * circumference : 0
    acc.push({
      ...seg,
      dash,
      offset: -previousOffset,
    })
    return acc
  }, [])

  const healthyPercent = total > 0 ? Math.round((online / total) * 100) : 0
  const checks24h = stats.checks24h ?? 0
  const success24h = stats.successfulChecks24h ?? 0
  const failed24h = stats.failedChecks24h ?? 0
  const successPct = checks24h > 0 ? (success24h / checks24h) * 100 : 0
  const failedPct = checks24h > 0 ? (failed24h / checks24h) * 100 : 0

  const outcomes = useMemo(() => {
    const counts = { success: 0, failed: 0, timeout: 0, error: 0 }
    for (const item of activity) {
      counts[item.status] += 1
    }
    return counts
  }, [activity])

  return (
    <article className="analytics-card" aria-labelledby="health-distribution-title">
      <div className="analytics-card-header">
        <div>
          <h3 className="analytics-card-title" id="health-distribution-title">
            Fleet health &amp; check reliability
          </h3>
          <p className="analytics-card-subtitle">
            Service status mix and 24-hour check pass rate
          </p>
        </div>
      </div>

      <div className="analytics-donut-layout">
        <div className="analytics-donut-wrap">
          <svg viewBox="0 0 120 120" role="img" aria-label="Service fleet status distribution">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="var(--chart-grid)"
              strokeWidth="14"
            />
            {total > 0 &&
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
            <strong>{total > 0 ? `${healthyPercent}%` : '—'}</strong>
            <span>{total} services</span>
          </div>
        </div>

        <ul className="analytics-legend-list">
          {segments.map((seg) => (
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
          <span>24h check pass rate</span>
          <strong>
            {checks24h > 0 && stats.uptime24h !== null
              ? `${stats.uptime24h.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
              : '—'}
          </strong>
        </div>
        <div
          className="analytics-stacked-track"
          role="img"
          aria-label={`24-hour checks: ${success24h} passed, ${failed24h} failed`}
        >
          {checks24h > 0 && (
            <>
              <div
                className="analytics-stacked-fill--success"
                style={{ width: `${successPct}%` }}
              />
              <div
                className="analytics-stacked-fill--failed"
                style={{ width: `${failedPct}%` }}
              />
            </>
          )}
        </div>
      </div>

      <div className="analytics-outcome-row" aria-label="Recent check outcomes">
        <div className="analytics-outcome-tile">
          <span>Passed</span>
          <strong>{outcomes.success}</strong>
        </div>
        <div className="analytics-outcome-tile">
          <span>Failed</span>
          <strong>{outcomes.failed}</strong>
        </div>
        <div className="analytics-outcome-tile">
          <span>Timeout</span>
          <strong>{outcomes.timeout}</strong>
        </div>
        <div className="analytics-outcome-tile">
          <span>Error</span>
          <strong>{outcomes.error}</strong>
        </div>
      </div>
    </article>
  )
}

function ServicePerformanceCard({
  activity,
}: {
  activity: DashboardActivityItem[]
}) {
  const rows: ServiceMetricAggregate[] = useMemo(() => {
    const grouped = new Map<
      string,
      {
        serviceId: string
        serviceName: string
        checks: number
        passed: number
        responseSum: number
        responseCount: number
        latestStatus: DashboardActivityItem['status']
      }
    >()

    for (const item of activity) {
      const existing = grouped.get(item.serviceId)
      if (!existing) {
        grouped.set(item.serviceId, {
          serviceId: item.serviceId,
          serviceName: item.serviceName,
          checks: 1,
          passed: item.status === 'success' ? 1 : 0,
          responseSum: item.responseTime ?? 0,
          responseCount: item.responseTime !== null ? 1 : 0,
          latestStatus: item.status,
        })
      } else {
        existing.checks += 1
        if (item.status === 'success') {
          existing.passed += 1
        }
        if (item.responseTime !== null) {
          existing.responseSum += item.responseTime
          existing.responseCount += 1
        }
      }
    }

    return Array.from(grouped.values())
      .map((entry) => ({
        serviceId: entry.serviceId,
        serviceName: entry.serviceName,
        checks: entry.checks,
        passed: entry.passed,
        avgResponseTime:
          entry.responseCount > 0
            ? Math.round(entry.responseSum / entry.responseCount)
            : null,
        latestStatus: entry.latestStatus,
      }))
      .sort((a, b) => b.checks - a.checks)
      .slice(0, 6)
  }, [activity])

  const maxLatency = Math.max(
    1,
    ...rows.map((row) => row.avgResponseTime ?? 0),
  )

  return (
    <article className="analytics-card" aria-labelledby="service-comparison-title">
      <div className="analytics-card-header">
        <div>
          <h3 className="analytics-card-title" id="service-comparison-title">
            Service latency &amp; pass rate breakdown
          </h3>
          <p className="analytics-card-subtitle">
            Average response time and recent pass rate per monitored service
          </p>
        </div>
        <span className="analytics-kpi-pill">
          <span>Sample</span>
          <strong>{activity.length} checks</strong>
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="analytics-empty-chart">
          Per-service latency and reliability bars will populate once checks are recorded.
        </div>
      ) : (
        <div className="analytics-bar-list">
          {rows.map((row) => {
            const passRate = Math.round((row.passed / row.checks) * 100)
            const barWidth =
              row.avgResponseTime !== null
                ? Math.max(6, Math.round((row.avgResponseTime / maxLatency) * 100))
                : 0
            const fillTone =
              passRate < 80
                ? 'analytics-bar-fill--danger'
                : passRate < 98
                  ? 'analytics-bar-fill--amber'
                  : ''

            return (
              <div className="analytics-bar-row" key={row.serviceId}>
                <div className="analytics-bar-meta">
                  <Link
                    className="analytics-bar-name"
                    to={`/services/${row.serviceId}`}
                  >
                    {row.serviceName}
                  </Link>
                  <span className="analytics-bar-numbers">
                    <span>{row.checks} checks</span>
                    <span>{passRate}% ok</span>
                    <strong>
                      {row.avgResponseTime !== null
                        ? `${row.avgResponseTime.toLocaleString()} ms`
                        : '—'}
                    </strong>
                  </span>
                </div>
                <div className="analytics-bar-track">
                  <div
                    className={`analytics-bar-fill ${fillTone}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </article>
  )
}

export function DashboardAnalyticsCharts({
  summary,
  stats,
  activity,
}: DashboardAnalyticsChartsProps) {
  return (
    <section className="analytics-section" aria-labelledby="analytics-section-title">
      <div className="summary-section-heading">
        <div>
          <h2 id="analytics-section-title">Performance &amp; analytics</h2>
          <p>Latency trends, service health distribution, and reliability metrics.</p>
        </div>
      </div>

      <div className="analytics-grid">
        <ResponseLatencyCard activity={activity} />
        <HealthDistributionCard
          summary={summary}
          stats={stats}
          activity={activity}
        />
      </div>

      <div className="analytics-grid analytics-grid--full">
        <ServicePerformanceCard activity={activity} />
      </div>
    </section>
  )
}

export function DashboardAnalyticsChartsSkeleton() {
  return (
    <section className="analytics-section" aria-labelledby="analytics-loading-title">
      <div className="summary-section-heading">
        <div>
          <h2 id="analytics-loading-title">Performance &amp; analytics</h2>
          <p>Latency trends, service health distribution, and reliability metrics.</p>
        </div>
      </div>
      <div className="analytics-grid" role="status" aria-busy="true" aria-label="Loading analytics charts">
        <div className="analytics-card">
          <div className="analytics-skeleton-chart" />
        </div>
        <div className="analytics-card">
          <div className="analytics-skeleton-chart" />
        </div>
      </div>
    </section>
  )
}
