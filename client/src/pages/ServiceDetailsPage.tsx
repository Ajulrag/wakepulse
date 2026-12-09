import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  getServiceCheckHistory,
  getServiceDetails,
  getServiceSummary,
  type ServiceCheckHistoryItem,
} from '../api/service-details'
import { pingMonitoredService, updateServiceEnabled } from '../api/services'
import { ApiRequestError } from '../api/request'
import { AppLayout } from '../components/AppLayout'
import '../components/AnalyticsCharts.css'
import '../components/DataTable.css'
import './ServiceDetailsPage.css'
import { useAuth } from '../context/useAuth'
import {
  loadWorkspacePreferences,
  type MonitoringWindow,
} from '../preferences'
import type {
  ManualCheckStatus,
  MonitoredService,
  ServiceStatus,
  ServiceSummaryResponse,
} from '../types/service'

type ServiceDetailsState =
  | { status: 'loading' }
  | { status: 'success'; serviceId: string; service: MonitoredService }
  | { status: 'not-found'; serviceId: string }
  | { status: 'session-error'; serviceId: string }
  | { status: 'error'; serviceId: string; message: string }

type StatsWindow = MonitoringWindow
type CheckSortColumn = 'status' | 'statusCode' | 'responseTime' | 'checkedAt'
type SortDirection = 'asc' | 'desc'

const serviceStatusLabels: Record<ServiceStatus, string> = {
  unknown: 'Unknown',
  online: 'Online',
  offline: 'Offline',
  disabled: 'Disabled',
}

const checkStatusLabels: Record<ManualCheckStatus, string> = {
  success: 'Success',
  failed: 'Failed',
  timeout: 'Timeout',
  error: 'Error',
}

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function getProviderLabel(provider: MonitoredService['provider']): string {
  if (provider === 'fly') {
    return 'Fly.io'
  }

  return `${provider[0].toUpperCase()}${provider.slice(1)}`
}

function getServiceHost(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return 'Configured service address'
  }
}

function formatDateTime(value: string | null, emptyLabel: string): string {
  if (value === null) {
    return emptyLabel
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date)
}

function formatInterval(intervalSeconds: number): string {
  if (intervalSeconds % 86400 === 0) {
    const days = intervalSeconds / 86400
    return `${days} ${days === 1 ? 'day' : 'days'}`
  }

  if (intervalSeconds % 3600 === 0) {
    const hours = intervalSeconds / 3600
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }

  if (intervalSeconds % 60 === 0) {
    const minutes = intervalSeconds / 60
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }

  return `${intervalSeconds} ${intervalSeconds === 1 ? 'second' : 'seconds'}`
}

function getSafeErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === null) {
      if (error.message === 'The WakePulse API returned an unexpected service response.') {
        return 'WakePulse returned service details in an unexpected format. Please try again.'
      }

      return 'WakePulse could not be reached. Check your connection and try again.'
    }

    if (error.status >= 500) {
      return 'Service details are temporarily unavailable. Please try again shortly.'
    }

    return error.message
  }

  return 'Unable to load this service. Please try again.'
}

function SortIcon({
  active,
  direction,
}: {
  active: boolean
  direction: SortDirection
}) {
  return (
    <svg
      className={`wp-table-sort-icon${active ? ' wp-table-sort-icon--active' : ''}`}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      {direction === 'asc' ? <path d="m4 10 4-4 4 4" /> : <path d="m4 6 4 4 4-4" />}
    </svg>
  )
}

function ServiceLatencyChart({ checks }: { checks: ServiceCheckHistoryItem[] }) {
  const gradientId = useId()
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  const points = useMemo(
    () =>
      checks
        .filter(
          (item): item is ServiceCheckHistoryItem & { responseTime: number } =>
            item.responseTime !== null,
        )
        .slice(0, 36)
        .reverse(),
    [checks],
  )

  const stats = useMemo(() => {
    if (points.length === 0) return null
    const values = points.map((p) => p.responseTime)
    const sorted = [...values].sort((a, b) => a - b)
    const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length)
    const p95Idx = Math.min(
      sorted.length - 1,
      Math.max(0, Math.ceil(0.95 * sorted.length) - 1),
    )
    return {
      latest: values[values.length - 1],
      avg,
      p95: sorted[p95Idx],
      max: sorted[sorted.length - 1],
    }
  }, [points])

  const width = 760
  const height = 190
  const padLeft = 48
  const padRight = 16
  const padTop = 16
  const padBottom = 26
  const plotWidth = width - padLeft - padRight
  const plotHeight = height - padTop - padBottom
  const maxVal = Math.max(50, stats?.max ?? 100)
  const yTicks = [0, Math.round(maxVal / 2), maxVal]

  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (index / (points.length - 1)) * plotWidth
    const y = padTop + plotHeight - (point.responseTime / maxVal) * plotHeight
    return { x, y, point }
  })

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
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
    <div className="analytics-section">
      <article className="analytics-card" aria-labelledby="service-latency-chart-title">
        <div className="analytics-card-header">
          <div>
            <h3 className="analytics-card-title" id="service-latency-chart-title">
              Response latency history
            </h3>
            <p className="analytics-card-subtitle">
              Recent check response times for this service
            </p>
          </div>
          {stats && (
            <div className="analytics-kpi-strip">
              <div className="analytics-kpi-pill">
                <span>Latest</span>
                <strong>{stats.latest.toLocaleString()} ms</strong>
              </div>
              <div className="analytics-kpi-pill">
                <span>Avg</span>
                <strong>{stats.avg.toLocaleString()} ms</strong>
              </div>
              <div className="analytics-kpi-pill">
                <span>P95</span>
                <strong>{stats.p95.toLocaleString()} ms</strong>
              </div>
              <div className="analytics-kpi-pill">
                <span>Peak</span>
                <strong>{stats.max.toLocaleString()} ms</strong>
              </div>
            </div>
          )}
        </div>

        {highlighted && (
          <div className="analytics-inspector" aria-live="polite">
            <div className="analytics-inspector-main">
              <span
                className={`analytics-status-chip analytics-status-chip--${highlighted.point.status}`}
              >
                {checkStatusLabels[highlighted.point.status]}
                {highlighted.point.statusCode !== null
                  ? ` · ${highlighted.point.statusCode}`
                  : ''}
              </span>
              {highlighted.point.error && (
                <span>{highlighted.point.error}</span>
              )}
            </div>
            <span className="analytics-inspector-meta">
              {highlighted.point.responseTime.toLocaleString()} ms ·{' '}
              {formatDateTime(highlighted.point.checkedAt, 'Unknown time')}
            </span>
          </div>
        )}

        {coords.length === 0 ? (
          <div className="analytics-empty-chart">
            No response-time measurements recorded yet for this service.
          </div>
        ) : (
          <div className="analytics-svg-wrap">
            <svg
              className="analytics-svg"
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Service response latency trend"
              onMouseLeave={() => setActiveIndex(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0c8b7c" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#0c8b7c" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {yTicks.map((tick) => {
                const y = padTop + plotHeight - (tick / maxVal) * plotHeight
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
              {coords.map(({ x, y, point }, index) => {
                const isSelected = highlighted?.point.id === point.id
                return (
                  <g key={point.id}>
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 5 : 3}
                      fill={point.status === 'success' ? '#10b981' : '#ef4444'}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    <circle
                      className="analytics-point-hit"
                      cx={x}
                      cy={y}
                      r={11}
                      tabIndex={0}
                      aria-label={`${point.responseTime} ms (${point.status})`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onFocus={() => setActiveIndex(index)}
                    />
                  </g>
                )
              })}
            </svg>
          </div>
        )}
      </article>
    </div>
  )
}

export function ServiceDetailsPage() {
  const { serviceId } = useParams<{ serviceId: string }>()
  const { refreshUser } = useAuth()
  const refreshUserRef = useRef(refreshUser)
  const sessionRefreshAttempted = useRef(false)
  const [requestState, setRequestState] = useState<ServiceDetailsState>({
    status: 'loading',
  })
  const [retryCount, setRetryCount] = useState(0)

  const [statsWindow, setStatsWindow] = useState<StatsWindow>(
    () => loadWorkspacePreferences().defaultWindow,
  )
  const [statsRetryCount, setStatsRetryCount] = useState(0)
  const [statsState, setStatsState] = useState<
    | { status: 'idle' }
    | {
        status: 'success'
        serviceId: string
        window: StatsWindow
        retryCount: number
        data: ServiceSummaryResponse['summary']
      }
    | {
        status: 'error'
        serviceId: string
        window: StatsWindow
        retryCount: number
        message: string
      }
  >({ status: 'idle' })

  const [checksState, setChecksState] = useState<
    | { status: 'idle' }
    | {
        status: 'success'
        serviceId: string
        retryCount: number
        items: ServiceCheckHistoryItem[]
      }
    | {
        status: 'error'
        serviceId: string
        retryCount: number
        message: string
      }
  >({ status: 'idle' })
  const [checkSearch, setCheckSearch] = useState('')
  const [checkStatusFilter, setCheckStatusFilter] = useState<'all' | ManualCheckStatus>('all')
  const [checkSortColumn, setCheckSortColumn] = useState<CheckSortColumn>('checkedAt')
  const [checkSortDirection, setCheckSortDirection] = useState<SortDirection>('desc')
  const [checkPageSize, setCheckPageSize] = useState(10)
  const [checkPage, setCheckPage] = useState(1)

  const [actionNotice, setActionNotice] = useState<{
    tone: 'info' | 'error'
    text: string
  } | null>(null)
  const [isPinging, setIsPinging] = useState(false)
  const [isToggling, setIsToggling] = useState(false)

  useEffect(() => {
    refreshUserRef.current = refreshUser
  }, [refreshUser])

  useEffect(() => {
    if (!serviceId) {
      return
    }

    const controller = new AbortController()

    getServiceDetails(serviceId, controller.signal)
      .then((service) => {
        sessionRefreshAttempted.current = false
        setRequestState({ status: 'success', serviceId, service })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }

        const status = error instanceof ApiRequestError ? error.status : null

        if (status === 404) {
          setRequestState({ status: 'not-found', serviceId })
          return
        }

        if (status === 401 || status === 403) {
          setRequestState({ status: 'session-error', serviceId })

          if (!sessionRefreshAttempted.current) {
            sessionRefreshAttempted.current = true
            void refreshUserRef.current()
          }

          return
        }

        setRequestState({
          status: 'error',
          serviceId,
          message: getSafeErrorMessage(error),
        })
      })

    return () => controller.abort()
  }, [retryCount, serviceId])

  const currentState: ServiceDetailsState =
    serviceId === undefined
      ? {
          status: 'error',
          serviceId: '',
          message: 'The service address is incomplete. Return to Services and select a service.',
        }
      : requestState.status === 'loading' || requestState.serviceId === serviceId
        ? requestState
        : { status: 'loading' }

  const service = currentState.status === 'success' ? currentState.service : null

  const retry = () => {
    setRequestState({ status: 'loading' })
    setRetryCount((count) => count + 1)
  }

  const retrySession = async () => {
    await refreshUserRef.current()
    retry()
  }

  useEffect(() => {
    if (!serviceId || currentState.status !== 'success') {
      return
    }
    const controller = new AbortController()
    getServiceSummary(serviceId, statsWindow, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setStatsState({
            status: 'success',
            serviceId,
            window: statsWindow,
            retryCount: statsRetryCount,
            data,
          })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const msg =
          error instanceof ApiRequestError
            ? error.message
            : 'Unable to load statistics.'
        setStatsState({
          status: 'error',
          serviceId,
          window: statsWindow,
          retryCount: statsRetryCount,
          message: msg,
        })
      })
    return () => controller.abort()
  }, [serviceId, statsWindow, statsRetryCount, currentState.status])

  useEffect(() => {
    if (!serviceId || currentState.status !== 'success') {
      return
    }
    const controller = new AbortController()
    const combinedRetry = retryCount + statsRetryCount
    getServiceCheckHistory(serviceId, 50, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setChecksState({
            status: 'success',
            serviceId,
            retryCount: combinedRetry,
            items,
          })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setChecksState({
          status: 'error',
          serviceId,
          retryCount: combinedRetry,
          message:
            error instanceof ApiRequestError
              ? error.message
              : 'Unable to load check history.',
        })
      })
    return () => controller.abort()
  }, [serviceId, currentState.status, retryCount, statsRetryCount])

  const checksMatch =
    checksState.status !== 'idle' &&
    checksState.serviceId === serviceId &&
    checksState.retryCount === retryCount + statsRetryCount
  const checks = useMemo(
    () => (checksMatch && checksState.status === 'success' ? checksState.items : []),
    [checksMatch, checksState],
  )
  const checksError =
    checksMatch && checksState.status === 'error' ? checksState.message : null
  const checksLoading =
    currentState.status === 'loading' || (service !== null && !checksMatch)

  const statsMatch =
    statsState.status !== 'idle' &&
    statsState.serviceId === serviceId &&
    statsState.window === statsWindow &&
    statsState.retryCount === statsRetryCount
  const statsData =
    statsMatch && statsState.status === 'success' ? statsState.data : null
  const statsError =
    statsMatch && statsState.status === 'error' ? statsState.message : null
  const statsLoading =
    currentState.status === 'loading' || (service !== null && !statsMatch)
  const metrics = statsData?.metrics

  const handleManualPing = async () => {
    if (!service || !service.enabled || isPinging || isToggling) return
    setIsPinging(true)
    setActionNotice(null)
    try {
      const response = await pingMonitoredService(service.id)
      setRequestState({
        status: 'success',
        serviceId: service.id,
        service: response.service,
      })
      setStatsRetryCount((count) => count + 1)
      setActionNotice({
        tone: response.check.status === 'success' ? 'info' : 'error',
        text:
          response.check.status === 'success'
            ? `Manual check succeeded (${response.check.statusCode ?? 'OK'} in ${response.check.responseTime ?? 0} ms).`
            : `Manual check reported ${response.check.status}${response.check.error ? `: ${response.check.error}` : '.'}`,
      })
    } catch (error: unknown) {
      setActionNotice({
        tone: 'error',
        text:
          error instanceof ApiRequestError
            ? error.message
            : 'Unable to run manual check right now.',
      })
    } finally {
      setIsPinging(false)
    }
  }

  const handleToggleEnabled = async () => {
    if (!service || isToggling || isPinging) return
    setIsToggling(true)
    setActionNotice(null)
    try {
      const updated = await updateServiceEnabled(service.id, !service.enabled)
      setRequestState({
        status: 'success',
        serviceId: service.id,
        service: updated,
      })
      setActionNotice({
        tone: 'info',
        text: updated.enabled
          ? 'Monitoring enabled for this service.'
          : 'Monitoring paused for this service.',
      })
    } catch (error: unknown) {
      setActionNotice({
        tone: 'error',
        text:
          error instanceof ApiRequestError
            ? error.message
            : 'Unable to update monitoring state.',
      })
    } finally {
      setIsToggling(false)
    }
  }

  const filteredChecks = useMemo(() => {
    const query = checkSearch.trim().toLowerCase()
    const filtered = checks.filter((item) => {
      if (checkStatusFilter !== 'all' && item.status !== checkStatusFilter) {
        return false
      }
      if (query) {
        const haystack = [
          checkStatusLabels[item.status],
          item.statusCode !== null ? String(item.statusCode) : '',
          item.error ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }
      return true
    })

    const sorted = [...filtered]
    sorted.sort((left, right) => {
      let comparison = 0
      switch (checkSortColumn) {
        case 'status':
          comparison = left.status.localeCompare(right.status)
          break
        case 'statusCode':
          comparison = (left.statusCode ?? -1) - (right.statusCode ?? -1)
          break
        case 'responseTime':
          comparison = (left.responseTime ?? -1) - (right.responseTime ?? -1)
          break
        case 'checkedAt':
          comparison =
            new Date(left.checkedAt).getTime() - new Date(right.checkedAt).getTime()
          break
      }
      return checkSortDirection === 'asc' ? comparison : -comparison
    })
    return sorted
  }, [checkSearch, checkSortColumn, checkSortDirection, checkStatusFilter, checks])

  const checkPageCount = Math.max(1, Math.ceil(filteredChecks.length / checkPageSize))
  const currentCheckPage = Math.min(checkPage, checkPageCount)
  const paginatedChecks = useMemo(() => {
    const start = (currentCheckPage - 1) * checkPageSize
    return filteredChecks.slice(start, start + checkPageSize)
  }, [currentCheckPage, checkPageSize, filteredChecks])

  const toggleCheckSort = (column: CheckSortColumn) => {
    if (checkSortColumn === column) {
      setCheckSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setCheckSortColumn(column)
      setCheckSortDirection(column === 'checkedAt' ? 'desc' : 'asc')
    }
    setCheckPage(1)
  }

  const showColdStartHint =
    service !== null &&
    service.lastError === 'Request timed out' &&
    (service.provider === 'render' ||
      service.intervalSeconds >= 900 ||
      service.timeoutSeconds <= 20)

  return (
    <AppLayout activePage="services">
      <div
        className="page-content service-details-page"
        aria-busy={currentState.status === 'loading'}
      >
        <div className="service-details-topbar">
          <Link className="service-details-back-link" to="/services">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m12.5 4.5-5.5 5.5 5.5 5.5" />
            </svg>
            Back to Services
          </Link>
        </div>

        <section
          className="service-details-header-card"
          aria-labelledby="service-details-title"
        >
          <div className="service-details-header-copy">
            <p className="eyebrow">SERVICE MONITORING</p>
            <h1 id="service-details-title">
              {service?.name ?? 'Service details'}
            </h1>
            {service ? (
              <div className="service-details-header-sub">
                <span>{getProviderLabel(service.provider)}</span>
                <span>·</span>
                <span>{getServiceHost(service.url)}</span>
                <code>{service.endpoint}</code>
              </div>
            ) : (
              <p className="page-description">
                Current configuration and latest monitoring state for this service.
              </p>
            )}
          </div>

          {service && (
            <div className="service-details-header-actions">
              <button
                type="button"
                className="sd-action-btn sd-action-btn--primary"
                disabled={!service.enabled || isPinging || isToggling}
                onClick={() => void handleManualPing()}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M3 10h3l2-4 4 8 2-4h3" />
                </svg>
                {isPinging ? 'Checking…' : 'Ping now'}
              </button>
              <button
                type="button"
                className="sd-action-btn sd-action-btn--secondary"
                disabled={isToggling || isPinging}
                onClick={() => void handleToggleEnabled()}
              >
                {isToggling
                  ? 'Updating…'
                  : service.enabled
                    ? 'Pause monitoring'
                    : 'Resume monitoring'}
              </button>
            </div>
          )}
        </section>

        {actionNotice && (
          <p
            className={`sd-action-notice${actionNotice.tone === 'error' ? ' sd-action-notice--error' : ''}`}
            role={actionNotice.tone === 'error' ? 'alert' : 'status'}
          >
            {actionNotice.text}
          </p>
        )}

        <section
          className="sd-section"
          aria-labelledby="service-details-overview-title"
        >
          <div className="sd-section-head">
            <div>
              <h2 id="service-details-overview-title">Monitoring overview</h2>
              <p>Health and schedule information reported by WakePulse.</p>
            </div>
          </div>

          {currentState.status === 'loading' && (
            <div
              className="dashboard-panel service-details-loading"
              role="status"
              aria-live="polite"
            >
              <span className="visually-hidden">Loading service details…</span>
              <span className="skeleton-bar skeleton-bar--label" aria-hidden="true" />
              <span className="skeleton-bar skeleton-bar--value" aria-hidden="true" />
              <span className="skeleton-bar skeleton-bar--description" aria-hidden="true" />
            </div>
          )}

          {currentState.status === 'not-found' && (
            <div className="dashboard-panel service-details-message" role="alert">
              <h3>Service not found</h3>
              <p>
                This service is unavailable or may no longer belong to your account.
              </p>
              <Link className="service-details-back-link" to="/services">
                Back to Services
              </Link>
            </div>
          )}

          {currentState.status === 'session-error' && (
            <div className="dashboard-error" role="alert">
              <div className="dashboard-error-copy">
                <span className="dashboard-error-mark" aria-hidden="true">!</span>
                <div>
                  <h3>Session verification required</h3>
                  <p>WakePulse is checking your session before loading this service.</p>
                </div>
              </div>
              <button
                className="dashboard-retry-button"
                type="button"
                onClick={() => void retrySession()}
              >
                Verify session
              </button>
            </div>
          )}

          {currentState.status === 'error' && (
            <div className="dashboard-error" role="alert">
              <div className="dashboard-error-copy">
                <span className="dashboard-error-mark" aria-hidden="true">!</span>
                <div>
                  <h3>Service details unavailable</h3>
                  <p>{currentState.message}</p>
                </div>
              </div>
              <button
                className="dashboard-retry-button"
                type="button"
                onClick={retry}
              >
                Try again
              </button>
            </div>
          )}

          {service && (
            <>
              <div className="service-overview-grid" aria-label="Service status overview">
                <article className={`service-overview-card service-overview-card--${service.status}`}>
                  <div className="service-overview-card-heading">
                    <h3>Health</h3>
                    <span
                      className={`service-overview-indicator service-overview-indicator--${service.status}`}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="service-overview-value">
                    {serviceStatusLabels[service.status]}
                  </p>
                  <p className="service-overview-desc">
                    {service.status === 'online' && 'Service is responding successfully.'}
                    {service.status === 'offline' && 'Service did not respond to the latest check.'}
                    {service.status === 'unknown' && 'Health has not yet been established.'}
                    {service.status === 'disabled' && 'Monitoring is disabled; health is not tracked.'}
                  </p>
                </article>

                <article
                  className={`service-overview-card service-overview-card--${service.enabled ? 'enabled' : 'disabled'}`}
                >
                  <div className="service-overview-card-heading">
                    <h3>Monitoring</h3>
                    <span
                      className={`service-overview-indicator service-overview-indicator--${service.enabled ? 'enabled' : 'disabled'}`}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="service-overview-value">
                    {service.enabled ? 'Enabled' : 'Disabled'}
                  </p>
                  <p className="service-overview-desc">
                    {service.enabled
                      ? 'Checks are scheduled and running.'
                      : 'No checks are scheduled.'}
                  </p>
                </article>

                <article className="service-overview-card service-overview-card--checks">
                  <div className="service-overview-card-heading">
                    <h3>Last check</h3>
                    <span
                      className="service-overview-indicator service-overview-indicator--checks"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="service-overview-value">
                    {service.lastCheckedAt === null
                      ? 'Never'
                      : formatDateTime(service.lastCheckedAt, 'Never')}
                  </p>
                  <p className="service-overview-desc">
                    {service.lastCheckedAt === null
                      ? 'No checks recorded yet.'
                      : 'Most recent monitoring check.'}
                  </p>
                </article>

                <article className="service-overview-card service-overview-card--checks">
                  <div className="service-overview-card-heading">
                    <h3>Next check</h3>
                    <span
                      className="service-overview-indicator service-overview-indicator--checks"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="service-overview-value">
                    {!service.enabled
                      ? 'Disabled'
                      : service.nextCheckAt === null
                        ? 'Not scheduled'
                        : formatDateTime(service.nextCheckAt, 'Not scheduled')}
                  </p>
                  <p className="service-overview-desc">
                    {!service.enabled
                      ? 'Monitoring is disabled.'
                      : service.nextCheckAt === null
                        ? 'No upcoming check scheduled.'
                        : 'Next scheduled monitoring check.'}
                  </p>
                </article>
              </div>

              <div className="sd-config-card">
                <div className="sd-config-top">
                  <div className="sd-config-host">
                    <span className="sd-config-provider">
                      {getProviderLabel(service.provider)}
                    </span>
                    <h3>{service.url}</h3>
                    <p className="sd-config-endpoint">
                      <span>Endpoint</span>
                      <code>{service.method} {service.endpoint}</code>
                    </p>
                  </div>

                  <div className="service-details-statuses">
                    <span
                      className={`service-details-monitoring ${service.enabled ? 'service-details-monitoring--enabled' : 'service-details-monitoring--disabled'}`}
                    >
                      Monitoring {service.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                    <span className={`services-status services-status--${service.status}`}>
                      <span className="services-status-mark" aria-hidden="true" />
                      {serviceStatusLabels[service.status]}
                    </span>
                  </div>
                </div>

                <dl className="sd-facts-grid">
                  <div>
                    <dt>Check interval</dt>
                    <dd>{formatInterval(service.intervalSeconds)}</dd>
                  </div>
                  <div>
                    <dt>Request timeout</dt>
                    <dd>{service.timeoutSeconds} seconds</dd>
                  </div>
                  <div>
                    <dt>Last HTTP status</dt>
                    <dd>
                      {service.lastStatusCode === null
                        ? 'Not available yet'
                        : `HTTP ${service.lastStatusCode}`}
                    </dd>
                  </div>
                  <div>
                    <dt>Last response time</dt>
                    <dd>
                      {service.lastResponseTime === null
                        ? 'Not available yet'
                        : `${service.lastResponseTime.toLocaleString()} ms`}
                    </dd>
                  </div>
                  <div>
                    <dt>Last checked</dt>
                    <dd>{formatDateTime(service.lastCheckedAt, 'Never checked')}</dd>
                  </div>
                  <div>
                    <dt>Last successful check</dt>
                    <dd>
                      {formatDateTime(service.lastSuccessAt, 'No successful check yet')}
                    </dd>
                  </div>
                  <div>
                    <dt>Next scheduled check</dt>
                    <dd>
                      {!service.enabled
                        ? 'Monitoring paused'
                        : formatDateTime(service.nextCheckAt, 'Not scheduled')}
                    </dd>
                  </div>
                  <div>
                    <dt>HTTP method</dt>
                    <dd>{service.method}</dd>
                  </div>
                </dl>

                <div
                  className={`sd-diagnostic-box${service.lastError !== null && service.status === 'offline' ? ' sd-diagnostic-box--error' : ''}`}
                  role="status"
                >
                  <span>
                    {service.lastCheckedAt === null
                      ? 'No monitoring checks have been recorded for this service.'
                      : service.lastError !== null
                        ? `Latest check reported an error: ${service.lastError}`
                        : 'No error details were reported by the latest check.'}
                  </span>
                  {showColdStartHint && (
                    <span className="sd-diagnostic-tip">
                      Tip: Services on Render free tier sleep after 15 minutes of inactivity and can take 20–50 seconds to cold-start. Setting a check interval shorter than 15 minutes (such as 5 or 10 minutes) and increasing Request Timeout to 30–60 seconds prevents cold-start timeouts.
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        <section className="sd-section" aria-labelledby="service-statistics-title">
          <div className="sd-section-head">
            <div>
              <h2 id="service-statistics-title">Monitoring statistics</h2>
              <p>Performance over the selected monitoring window.</p>
            </div>
            <div className="service-stats-window-selector">
              <label htmlFor="stats-window" className="visually-hidden">
                Monitoring window
              </label>
              <select
                id="stats-window"
                value={statsWindow}
                onChange={(e) => setStatsWindow(e.target.value as StatsWindow)}
                aria-label="Monitoring window"
              >
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </div>
          </div>

          {statsLoading && (
            <div className="dashboard-panel" role="status" aria-live="polite">
              <div className="service-stats-loading">
                <span className="visually-hidden">Loading statistics…</span>
                <span className="skeleton-bar skeleton-bar--label" aria-hidden="true" />
                <span className="skeleton-bar skeleton-bar--value" aria-hidden="true" />
                <span className="skeleton-bar skeleton-bar--description" aria-hidden="true" />
              </div>
            </div>
          )}

          {statsError !== null && (
            <div className="dashboard-error" role="alert">
              <div className="dashboard-error-copy">
                <span className="dashboard-error-mark" aria-hidden="true">!</span>
                <div>
                  <h3>Statistics unavailable</h3>
                  <p>{statsError}</p>
                </div>
              </div>
              <button
                className="dashboard-retry-button"
                type="button"
                onClick={() => setStatsRetryCount((count) => count + 1)}
              >
                Try again
              </button>
            </div>
          )}

          {statsData && metrics && (
            <div className="service-stats-grid" aria-label="Monitoring statistics">
              <article className="service-stats-card">
                <h3>Total checks</h3>
                <p className="service-stats-value">{metrics.totalChecks.toLocaleString()}</p>
                <p className="service-stats-desc">Checks in the selected window.</p>
              </article>
              <article className="service-stats-card service-stats-card--online">
                <h3>Successful</h3>
                <p className="service-stats-value">
                  {metrics.successfulChecks.toLocaleString()}
                </p>
                <p className="service-stats-desc">Checks that returned 2xx success.</p>
              </article>
              <article className="service-stats-card service-stats-card--offline">
                <h3>Failed</h3>
                <p className="service-stats-value">{metrics.failedChecks.toLocaleString()}</p>
                <p className="service-stats-desc">Checks that failed or timed out.</p>
              </article>
              <article className="service-stats-card service-stats-card--accent">
                <h3>Uptime</h3>
                <p className="service-stats-value">
                  {metrics.totalChecks > 0 ? `${metrics.uptimePercentage}%` : '—'}
                </p>
                <p className="service-stats-desc">
                  {metrics.totalChecks > 0
                    ? 'Percentage of successful checks.'
                    : 'No checks recorded in this window.'}
                </p>
              </article>
              <article className="service-stats-card service-stats-card--response">
                <h3>Avg response</h3>
                <p className="service-stats-value">
                  {metrics.averageResponseTime !== null
                    ? `${metrics.averageResponseTime.toLocaleString()} ms`
                    : '—'}
                </p>
                <p className="service-stats-desc">
                  {metrics.minimumResponseTime !== null &&
                  metrics.maximumResponseTime !== null
                    ? `Range: ${metrics.minimumResponseTime}–${metrics.maximumResponseTime} ms`
                    : 'No response time data available.'}
                </p>
              </article>
            </div>
          )}
        </section>

        {service && (
          <>
            <ServiceLatencyChart checks={checks} />

            <section
              className="wp-table-panel"
              aria-labelledby="service-checks-history-title"
            >
              <div className="wp-table-header">
                <div>
                  <h2 id="service-checks-history-title">Recent check history</h2>
                  <p>Latest recorded checks for {service.name}.</p>
                </div>
                <span className="wp-table-muted">
                  {filteredChecks.length.toLocaleString()} of{' '}
                  {checks.length.toLocaleString()} checks
                </span>
              </div>

              {checksLoading ? (
                <div className="wp-table-empty" role="status">
                  Loading check history…
                </div>
              ) : checksError ? (
                <div className="wp-table-empty" role="alert">
                  {checksError}
                </div>
              ) : checks.length === 0 ? (
                <div className="wp-table-empty" role="status">
                  No checks recorded yet for this service.
                </div>
              ) : (
                <>
                  <div className="wp-table-toolbar">
                    <div className="wp-table-search">
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <circle cx="8.5" cy="8.5" r="4.5" />
                        <path d="m12 12 4 4" />
                      </svg>
                      <label className="visually-hidden" htmlFor="service-checks-search">
                        Search check history
                      </label>
                      <input
                        id="service-checks-search"
                        type="search"
                        value={checkSearch}
                        onChange={(event) => {
                          setCheckSearch(event.currentTarget.value)
                          setCheckPage(1)
                        }}
                        placeholder="Search status, HTTP code, or error"
                      />
                    </div>

                    <div className="wp-table-filters">
                      <label className="wp-table-filter-field">
                        <span>Status</span>
                        <select
                          aria-label="Filter check history by status"
                          value={checkStatusFilter}
                          onChange={(event) => {
                            setCheckStatusFilter(
                              event.currentTarget.value as 'all' | ManualCheckStatus,
                            )
                            setCheckPage(1)
                          }}
                        >
                          <option value="all">All statuses</option>
                          <option value="success">Success</option>
                          <option value="failed">Failed</option>
                          <option value="timeout">Timeout</option>
                          <option value="error">Error</option>
                        </select>
                      </label>

                      <label className="wp-table-filter-field">
                        <span>Rows</span>
                        <select
                          className="wp-table-rows-select"
                          aria-label="Check history rows per page"
                          value={checkPageSize}
                          onChange={(event) => {
                            setCheckPageSize(Number(event.currentTarget.value))
                            setCheckPage(1)
                          }}
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                        </select>
                      </label>
                    </div>
                  </div>

                  {paginatedChecks.length === 0 ? (
                    <div className="wp-table-empty" role="status">
                      No checks match your search or status filter.
                    </div>
                  ) : (
                    <div className="wp-table-scroll" tabIndex={0}>
                      <table className="wp-table">
                        <thead>
                          <tr>
                            <th scope="col">
                              <button
                                type="button"
                                className="wp-table-sort-btn"
                                onClick={() => toggleCheckSort('status')}
                              >
                                Status
                                <SortIcon
                                  active={checkSortColumn === 'status'}
                                  direction={
                                    checkSortColumn === 'status'
                                      ? checkSortDirection
                                      : 'asc'
                                  }
                                />
                              </button>
                            </th>
                            <th scope="col">
                              <button
                                type="button"
                                className="wp-table-sort-btn"
                                onClick={() => toggleCheckSort('statusCode')}
                              >
                                HTTP Code
                                <SortIcon
                                  active={checkSortColumn === 'statusCode'}
                                  direction={
                                    checkSortColumn === 'statusCode'
                                      ? checkSortDirection
                                      : 'asc'
                                  }
                                />
                              </button>
                            </th>
                            <th scope="col">
                              <button
                                type="button"
                                className="wp-table-sort-btn"
                                onClick={() => toggleCheckSort('responseTime')}
                              >
                                Response
                                <SortIcon
                                  active={checkSortColumn === 'responseTime'}
                                  direction={
                                    checkSortColumn === 'responseTime'
                                      ? checkSortDirection
                                      : 'asc'
                                  }
                                />
                              </button>
                            </th>
                            <th scope="col">
                              <button
                                type="button"
                                className="wp-table-sort-btn"
                                onClick={() => toggleCheckSort('checkedAt')}
                              >
                                Checked
                                <SortIcon
                                  active={checkSortColumn === 'checkedAt'}
                                  direction={
                                    checkSortColumn === 'checkedAt'
                                      ? checkSortDirection
                                      : 'desc'
                                  }
                                />
                              </button>
                            </th>
                            <th scope="col">Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedChecks.map((item) => (
                            <tr key={item.id}>
                              <td>
                                <span
                                  className={`wp-table-pill wp-table-pill--${item.status}`}
                                >
                                  <span
                                    className="wp-table-pill-dot"
                                    aria-hidden="true"
                                  />
                                  {checkStatusLabels[item.status]}
                                </span>
                              </td>
                              <td className="wp-table-mono">
                                {item.statusCode ?? '—'}
                              </td>
                              <td className="wp-table-mono">
                                {item.responseTime !== null
                                  ? `${item.responseTime.toLocaleString()} ms`
                                  : '—'}
                              </td>
                              <td className="wp-table-muted">
                                <time dateTime={item.checkedAt}>
                                  {formatDateTime(item.checkedAt, 'Unknown')}
                                </time>
                              </td>
                              <td>
                                {item.error ? (
                                  <span className="wp-table-error-text">
                                    {item.error}
                                  </span>
                                ) : (
                                  <span className="wp-table-muted">
                                    Healthy response
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="wp-table-footer" aria-live="polite">
                    <span>
                      {filteredChecks.length > 0
                        ? `Showing ${(currentCheckPage - 1) * checkPageSize + 1}–${Math.min(currentCheckPage * checkPageSize, filteredChecks.length)} of ${filteredChecks.length}`
                        : '0 matching checks'}
                    </span>
                    <div className="wp-table-pagination">
                      <button
                        type="button"
                        className="wp-table-page-btn"
                        disabled={currentCheckPage <= 1}
                        onClick={() => setCheckPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <span className="wp-table-page-indicator">
                        Page {currentCheckPage} of {checkPageCount}
                      </span>
                      <button
                        type="button"
                        className="wp-table-page-btn"
                        disabled={currentCheckPage >= checkPageCount}
                        onClick={() =>
                          setCheckPage((p) => Math.min(checkPageCount, p + 1))
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </AppLayout>
  )
}
