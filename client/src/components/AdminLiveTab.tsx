import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getAdminLiveSnapshot,
  isLiveSnapshot,
  revokeAdminSession,
} from '../api/admin'
import { ApiRequestError } from '../api/request'
import type {
  AdminLiveBreakdownItem,
  AdminLiveSnapshot,
} from '../types/admin'
import './AnalyticsCharts.css'
import './DataTable.css'

type VisitorFilter = 'all' | 'online' | 'signed-in' | 'guest'
type VisitorSortColumn =
  | 'identity'
  | 'presence'
  | 'currentPath'
  | 'device'
  | 'pageViewsCount'
  | 'lastSeenAt'
type SortDirection = 'asc' | 'desc'
type EnvDimension = 'browsers' | 'os' | 'devices' | 'sources'

function formatRelativeTime(iso: string): string {
  const timestamp = Date.parse(iso)
  if (Number.isNaN(timestamp)) {
    return 'Unknown'
  }
  const diffSec = Math.max(0, Math.round((Date.now() - timestamp) / 1000))
  if (diffSec < 10) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return 'Unknown'
  }
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function LiveSortIcon({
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

function BreakdownBars({
  items,
  emptyText,
  toneClass = '',
}: {
  items: AdminLiveBreakdownItem[]
  emptyText: string
  toneClass?: string
}) {
  if (items.length === 0) {
    return <p className="admin-empty-copy">{emptyText}</p>
  }

  const total = Math.max(
    1,
    items.reduce((sum, item) => sum + item.count, 0),
  )
  const max = Math.max(1, ...items.map((item) => item.count))

  return (
    <div className="analytics-bar-list">
      {items.map((item) => {
        const pct = Math.round((item.count / total) * 100)
        const width = Math.max(6, Math.round((item.count / max) * 100))
        return (
          <div className="analytics-bar-row" key={item.label}>
            <div className="analytics-bar-meta">
              <span
                className="analytics-bar-name"
                style={{ textTransform: 'capitalize' }}
              >
                {item.label}
              </span>
              <span className="analytics-bar-numbers">
                <span>{pct}%</span>
                <strong>{item.count.toLocaleString()}</strong>
              </span>
            </div>
            <div className="analytics-bar-track">
              <div
                className={`analytics-bar-fill ${toneClass}`}
                style={{ width: `${width}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function AdminLiveTab({
  onAuthError,
}: {
  onAuthError: () => void
}) {
  const [snapshot, setSnapshot] = useState<AdminLiveSnapshot | null>(null)
  const [error, setError] = useState('')
  const [isLiveEnabled, setIsLiveEnabled] = useState(true)
  const [streamStatus, setStreamStatus] = useState<'stream' | 'polling' | 'paused'>('stream')
  const [manualLoading, setManualLoading] = useState(false)
  const [revokingId, setRevokingId] = useState<string | null>(null)

  const [envDimension, setEnvDimension] = useState<EnvDimension>('browsers')
  const [visitorSearch, setVisitorSearch] = useState('')
  const [visitorFilter, setVisitorFilter] = useState<VisitorFilter>('all')
  const [visitorSort, setVisitorSort] = useState<VisitorSortColumn>('lastSeenAt')
  const [visitorDir, setVisitorDir] = useState<SortDirection>('desc')
  const [visitorPageSize, setVisitorPageSize] = useState(10)
  const [visitorPage, setVisitorPage] = useState(1)

  const fetchSnapshot = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await getAdminLiveSnapshot(signal)
        if (!signal?.aborted) {
          setSnapshot(next)
          setError('')
        }
      } catch (err: unknown) {
        if (signal?.aborted) return
        if (
          err instanceof ApiRequestError &&
          (err.status === 401 || err.status === 403)
        ) {
          onAuthError()
        }
        setError(
          err instanceof ApiRequestError
            ? err.message
            : 'Unable to load live activity.',
        )
      }
    },
    [onAuthError],
  )

  useEffect(() => {
    const controller = new AbortController()
    void fetchSnapshot(controller.signal)

    if (!isLiveEnabled) {
      return () => controller.abort()
    }

    let fallbackTimer: number | null = null
    const startPollingFallback = () => {
      if (fallbackTimer !== null) return
      setStreamStatus('polling')
      fallbackTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void fetchSnapshot()
        }
      }, 8_000)
    }

    let eventSource: EventSource | null = null
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource('/api/admin/live/stream', {
        withCredentials: true,
      })

      eventSource.addEventListener('open', () => {
        setStreamStatus('stream')
        if (fallbackTimer !== null) {
          window.clearInterval(fallbackTimer)
          fallbackTimer = null
        }
      })

      eventSource.addEventListener('live', (event: MessageEvent<string>) => {
        try {
          const parsed: unknown = JSON.parse(event.data)
          if (
            typeof parsed === 'object' &&
            parsed !== null &&
            'live' in parsed &&
            isLiveSnapshot((parsed as { live: unknown }).live)
          ) {
            setSnapshot((parsed as { live: AdminLiveSnapshot }).live)
            setError('')
          }
        } catch {
          // Ignore malformed SSE frames
        }
      })

      eventSource.onerror = () => {
        startPollingFallback()
      }
    } else {
      startPollingFallback()
    }

    return () => {
      controller.abort()
      eventSource?.close()
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer)
      }
    }
  }, [fetchSnapshot, isLiveEnabled])

  const handleManualRefresh = async () => {
    setManualLoading(true)
    await fetchSnapshot()
    setManualLoading(false)
  }

  const handleRevokeSession = async (sessionId: string, label: string) => {
    if (
      !window.confirm(
        `Sign out "${label}" from this active session? They will need to log in again.`,
      )
    ) {
      return
    }
    setRevokingId(sessionId)
    setError('')
    try {
      await revokeAdminSession(sessionId)
      await fetchSnapshot()
    } catch (err: unknown) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : 'Unable to revoke session.',
      )
    } finally {
      setRevokingId(null)
    }
  }

  const filteredVisitors = useMemo(() => {
    if (!snapshot) return []
    const query = visitorSearch.trim().toLowerCase()

    const list = snapshot.visitors.filter((v) => {
      if (visitorFilter === 'online' && !v.isOnline) return false
      if (visitorFilter === 'signed-in' && !v.isAuthenticated) return false
      if (visitorFilter === 'guest' && v.isAuthenticated) return false

      if (query) {
        const haystack = [
          v.userName ?? 'guest',
          v.userEmail ?? '',
          v.currentPath,
          v.browser,
          v.os,
          v.deviceType,
          v.timezone ?? '',
          v.ipAddress ?? '',
          v.referrer ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }

      return true
    })

    const sorted = [...list]
    sorted.sort((left, right) => {
      let cmp = 0
      switch (visitorSort) {
        case 'identity':
          cmp = (left.userName ?? 'Guest').localeCompare(right.userName ?? 'Guest')
          break
        case 'presence':
          cmp =
            Number(left.isOnline) * 2 +
            Number(left.isRecentlyActive) -
            (Number(right.isOnline) * 2 + Number(right.isRecentlyActive))
          break
        case 'currentPath':
          cmp = left.currentPath.localeCompare(right.currentPath)
          break
        case 'device':
          cmp = `${left.deviceType} ${left.browser}`.localeCompare(
            `${right.deviceType} ${right.browser}`,
          )
          break
        case 'pageViewsCount':
          cmp = left.pageViewsCount - right.pageViewsCount
          break
        case 'lastSeenAt':
          cmp =
            new Date(left.lastSeenAt).getTime() -
            new Date(right.lastSeenAt).getTime()
          break
      }
      return visitorDir === 'asc' ? cmp : -cmp
    })

    return sorted
  }, [snapshot, visitorDir, visitorFilter, visitorSearch, visitorSort])

  const visitorPageCount = Math.max(
    1,
    Math.ceil(filteredVisitors.length / visitorPageSize),
  )
  const currentVisitorPage = Math.min(visitorPage, visitorPageCount)
  const paginatedVisitors = useMemo(() => {
    const start = (currentVisitorPage - 1) * visitorPageSize
    return filteredVisitors.slice(start, start + visitorPageSize)
  }, [currentVisitorPage, filteredVisitors, visitorPageSize])

  const toggleVisitorSort = (col: VisitorSortColumn) => {
    if (visitorSort === col) {
      setVisitorDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setVisitorSort(col)
      setVisitorDir(col === 'lastSeenAt' || col === 'pageViewsCount' ? 'desc' : 'asc')
    }
    setVisitorPage(1)
  }

  const effectiveStatus = !isLiveEnabled ? 'paused' : streamStatus
  const envItems = !snapshot
    ? []
    : envDimension === 'browsers'
      ? snapshot.browserBreakdown
      : envDimension === 'os'
        ? snapshot.osBreakdown
        : envDimension === 'devices'
          ? snapshot.deviceBreakdown
          : snapshot.referrerBreakdown

  return (
    <div className="admin-live-stack">
      <div className="admin-live-toolbar">
        <div className="admin-live-status-group">
          <span
            className={`admin-live-pill admin-live-pill--${effectiveStatus}`}
            role="status"
          >
            <span className="admin-live-dot" aria-hidden="true" />
            {effectiveStatus === 'stream' && 'Live stream connected'}
            {effectiveStatus === 'polling' && 'Auto-refreshing (8s)'}
            {effectiveStatus === 'paused' && 'Live updates paused'}
          </span>
          {snapshot && (
            <span className="admin-live-updated">
              Updated {formatRelativeTime(snapshot.generatedAt)}
            </span>
          )}
        </div>

        <div className="admin-live-actions">
          <button
            type="button"
            className="admin-secondary-button"
            onClick={() => setIsLiveEnabled((live) => !live)}
          >
            {isLiveEnabled ? 'Pause live' : 'Resume live'}
          </button>
          <button
            type="button"
            className="admin-refresh-button"
            disabled={manualLoading}
            onClick={() => void handleManualRefresh()}
          >
            <span aria-hidden="true">↻</span>
            {manualLoading ? 'Syncing…' : 'Sync now'}
          </button>
        </div>
      </div>

      {error && (
        <div className="admin-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void handleManualRefresh()}>
            Retry
          </button>
        </div>
      )}

      {!snapshot && !error && (
        <div className="admin-loading" role="status" aria-live="polite">
          Connecting to live activity monitor…
        </div>
      )}

      {snapshot && (
        <>
          <section className="admin-metric-grid" aria-label="Realtime app status">
            <article className="admin-metric-card admin-metric-card--teal">
              <span className="admin-metric-label">Online right now</span>
              <strong>{snapshot.onlineCount.toLocaleString()}</strong>
              <span className="admin-metric-detail">
                {snapshot.onlineSignedInCount} signed-in · {snapshot.onlineGuestCount} guests
              </span>
            </article>
            <article className="admin-metric-card admin-metric-card--blue">
              <span className="admin-metric-label">Active (15 min)</span>
              <strong>{snapshot.activeLast15mCount.toLocaleString()}</strong>
              <span className="admin-metric-detail">
                Recent active browser sessions
              </span>
            </article>
            <article className="admin-metric-card admin-metric-card--violet">
              <span className="admin-metric-label">Active auth sessions</span>
              <strong>{snapshot.activeAuthSessionsCount.toLocaleString()}</strong>
              <span className="admin-metric-detail">
                Non-expired user logins
              </span>
            </article>
            <article className="admin-metric-card admin-metric-card--amber">
              <span className="admin-metric-label">Checks (last 5m)</span>
              <strong>{snapshot.monitoringPulse.checksLast5m.toLocaleString()}</strong>
              <span className="admin-metric-detail">
                {snapshot.monitoringPulse.checksLast1m} in 1m ·{' '}
                {snapshot.monitoringPulse.failedLast5m} failed
              </span>
            </article>
          </section>

          <div className="analytics-grid analytics-grid--two">
            <section className="analytics-card" aria-labelledby="live-active-pages-title">
              <div className="analytics-card-header">
                <div>
                  <h2 className="analytics-card-title" id="live-active-pages-title">
                    Active pages right now
                  </h2>
                  <p className="analytics-card-subtitle">
                    Routes currently open across active users and visitors (2m window)
                  </p>
                </div>
                <span className="admin-period-label">
                  {snapshot.onlineCount} online
                </span>
              </div>
              <BreakdownBars
                items={snapshot.activePages}
                emptyText="No active pages in the last 2 minutes."
              />
            </section>

            <section className="analytics-card" aria-labelledby="live-env-title">
              <div className="analytics-card-header">
                <div>
                  <h2 className="analytics-card-title" id="live-env-title">
                    Visitor environment (24h)
                  </h2>
                  <p className="analytics-card-subtitle">
                    Browsers, operating systems, devices, and referral sources
                  </p>
                </div>
                <div className="analytics-segmented" role="group" aria-label="Environment dimension">
                  <button
                    type="button"
                    aria-pressed={envDimension === 'browsers'}
                    onClick={() => setEnvDimension('browsers')}
                  >
                    Browsers
                  </button>
                  <button
                    type="button"
                    aria-pressed={envDimension === 'os'}
                    onClick={() => setEnvDimension('os')}
                  >
                    OS
                  </button>
                  <button
                    type="button"
                    aria-pressed={envDimension === 'devices'}
                    onClick={() => setEnvDimension('devices')}
                  >
                    Devices
                  </button>
                  <button
                    type="button"
                    aria-pressed={envDimension === 'sources'}
                    onClick={() => setEnvDimension('sources')}
                  >
                    Sources
                  </button>
                </div>
              </div>
              <BreakdownBars
                items={envItems}
                emptyText="No visitor sessions recorded in the last 24 hours."
                toneClass="analytics-bar-fill--blue"
              />
            </section>
          </div>

          <section className="admin-panel admin-table-panel" aria-labelledby="live-visitors-title">
            <div className="admin-panel-heading admin-table-heading">
              <div>
                <h2 id="live-visitors-title">Live &amp; recent visitors</h2>
                <p>
                  Who is using WakePulse now and recently, including identity,
                  current route, device, timezone, referrer, and IP.
                </p>
              </div>
              <div className="admin-table-controls">
                <label className="admin-search">
                  <span className="sr-only">Search visitors</span>
                  <input
                    type="search"
                    placeholder="Search user, email, IP, page, device"
                    value={visitorSearch}
                    onChange={(event) => {
                      setVisitorSearch(event.target.value)
                      setVisitorPage(1)
                    }}
                    maxLength={100}
                  />
                </label>
                <label className="admin-filter-select">
                  <span>View</span>
                  <select
                    aria-label="Filter visitors"
                    value={visitorFilter}
                    onChange={(event) => {
                      setVisitorFilter(event.target.value as VisitorFilter)
                      setVisitorPage(1)
                    }}
                  >
                    <option value="all">All visitors</option>
                    <option value="online">Online now</option>
                    <option value="signed-in">Signed-in users</option>
                    <option value="guest">Guests only</option>
                  </select>
                </label>
                <label className="admin-filter-select">
                  <span>Rows</span>
                  <select
                    aria-label="Visitors rows per page"
                    value={visitorPageSize}
                    onChange={(event) => {
                      setVisitorPageSize(Number(event.target.value))
                      setVisitorPage(1)
                    }}
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="admin-table-scroll" tabIndex={0}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('identity')}
                      >
                        User / Identity
                        <LiveSortIcon
                          active={visitorSort === 'identity'}
                          direction={visitorSort === 'identity' ? visitorDir : 'asc'}
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('presence')}
                      >
                        Status
                        <LiveSortIcon
                          active={visitorSort === 'presence'}
                          direction={visitorSort === 'presence' ? visitorDir : 'desc'}
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('currentPath')}
                      >
                        Current Page
                        <LiveSortIcon
                          active={visitorSort === 'currentPath'}
                          direction={visitorSort === 'currentPath' ? visitorDir : 'asc'}
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('device')}
                      >
                        Device &amp; Browser
                        <LiveSortIcon
                          active={visitorSort === 'device'}
                          direction={visitorSort === 'device' ? visitorDir : 'asc'}
                        />
                      </button>
                    </th>
                    <th>Network &amp; Locale</th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('pageViewsCount')}
                      >
                        Views
                        <LiveSortIcon
                          active={visitorSort === 'pageViewsCount'}
                          direction={
                            visitorSort === 'pageViewsCount' ? visitorDir : 'desc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleVisitorSort('lastSeenAt')}
                      >
                        Last Seen
                        <LiveSortIcon
                          active={visitorSort === 'lastSeenAt'}
                          direction={visitorSort === 'lastSeenAt' ? visitorDir : 'desc'}
                        />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedVisitors.map((visitor) => (
                    <tr key={visitor.visitorId}>
                      <td>
                        {visitor.isAuthenticated && visitor.userName ? (
                          <>
                            <strong>
                              {visitor.userName}
                              {visitor.userRole === 'admin' ? ' · Admin' : ''}
                            </strong>
                            <span>{visitor.userEmail}</span>
                          </>
                        ) : (
                          <>
                            <strong>Guest visitor</strong>
                            <span>Session {visitor.visitorId.slice(0, 8)}</span>
                          </>
                        )}
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            visitor.isOnline
                              ? 'admin-badge--online'
                              : visitor.isRecentlyActive
                                ? 'admin-badge--admin'
                                : ''
                          }`}
                        >
                          {visitor.isOnline
                            ? 'Online now'
                            : visitor.isRecentlyActive
                              ? 'Idle (15m)'
                              : 'Offline'}
                        </span>
                      </td>
                      <td>
                        <code>{visitor.currentPath}</code>
                        <span>
                          {visitor.referrer ? `From ${visitor.referrer}` : 'Direct visit'}
                          {visitor.pathsVisited.length > 1
                            ? ` · ${visitor.pathsVisited.length} pages`
                            : ''}
                        </span>
                      </td>
                      <td>
                        <strong style={{ textTransform: 'capitalize' }}>
                          {visitor.deviceType} · {visitor.os}
                        </strong>
                        <span>
                          {visitor.browser}
                          {visitor.screen ? ` · ${visitor.screen}` : ''}
                        </span>
                      </td>
                      <td>
                        <strong>{visitor.ipAddress ?? 'IP unavailable'}</strong>
                        <span>
                          {[visitor.timezone, visitor.language]
                            .filter(Boolean)
                            .join(' · ') || 'Locale unavailable'}
                        </span>
                      </td>
                      <td>
                        <strong>{visitor.pageViewsCount.toLocaleString()}</strong>
                        <span>First {formatRelativeTime(visitor.firstSeenAt)}</span>
                      </td>
                      <td>
                        <strong>{formatRelativeTime(visitor.lastSeenAt)}</strong>
                        <span>{formatDateTime(visitor.lastSeenAt)}</span>
                      </td>
                    </tr>
                  ))}
                  {paginatedVisitors.length === 0 && (
                    <tr>
                      <td className="admin-empty" colSpan={7}>
                        No visitors match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="wp-table-footer" aria-live="polite">
              <span>
                {filteredVisitors.length > 0
                  ? `Showing ${(currentVisitorPage - 1) * visitorPageSize + 1}–${Math.min(currentVisitorPage * visitorPageSize, filteredVisitors.length)} of ${filteredVisitors.length}`
                  : '0 matching visitors'}
              </span>
              <div className="wp-table-pagination">
                <button
                  type="button"
                  className="wp-table-page-btn"
                  disabled={currentVisitorPage <= 1}
                  onClick={() => setVisitorPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="wp-table-page-indicator">
                  Page {currentVisitorPage} of {visitorPageCount}
                </span>
                <button
                  type="button"
                  className="wp-table-page-btn"
                  disabled={currentVisitorPage >= visitorPageCount}
                  onClick={() =>
                    setVisitorPage((p) => Math.min(visitorPageCount, p + 1))
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </section>

          <section className="admin-panel admin-table-panel" aria-labelledby="live-auth-sessions-title">
            <div className="admin-panel-heading admin-table-heading">
              <div>
                <h2 id="live-auth-sessions-title">Authenticated account sessions</h2>
                <p>
                  Active login sessions tracked by the server. You can revoke another
                  user’s session to sign them out immediately.
                </p>
              </div>
              <span className="admin-period-label">
                {snapshot.authSessions.length} active
              </span>
            </div>

            <div className="admin-table-scroll" tabIndex={0}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Role</th>
                    <th>Activity</th>
                    <th>Signed in</th>
                    <th>Last request</th>
                    <th>Expires</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.authSessions.map((session) => (
                    <tr key={session.id}>
                      <td>
                        <strong>
                          {session.userName}
                          {session.isCurrentSession ? ' (this session)' : ''}
                        </strong>
                        <span>{session.userEmail}</span>
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            session.userRole === 'admin' ? 'admin-badge--admin' : ''
                          }`}
                        >
                          {session.userRole}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            session.isOnlineNow ? 'admin-badge--online' : ''
                          }`}
                        >
                          {session.isOnlineNow ? 'Active now' : 'Idle'}
                        </span>
                      </td>
                      <td>{formatDateTime(session.createdAt)}</td>
                      <td>
                        <strong>{formatRelativeTime(session.lastUsedAt)}</strong>
                        <span>{formatDateTime(session.lastUsedAt)}</span>
                      </td>
                      <td>{formatDateTime(session.expiresAt)}</td>
                      <td>
                        {session.isCurrentSession ? (
                          <span className="admin-self-label">Current</span>
                        ) : (
                          <button
                            type="button"
                            className="admin-text-button admin-text-button--danger"
                            disabled={revokingId === session.id}
                            onClick={() =>
                              void handleRevokeSession(session.id, session.userName)
                            }
                          >
                            {revokingId === session.id ? 'Revoking…' : 'Revoke'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {snapshot.authSessions.length === 0 && (
                    <tr>
                      <td className="admin-empty" colSpan={7}>
                        No active authenticated sessions.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="admin-panel admin-table-panel" aria-labelledby="live-checks-pulse-title">
            <div className="admin-panel-heading admin-table-heading">
              <div>
                <h2 id="live-checks-pulse-title">Live monitoring check stream</h2>
                <p>
                  Most recent service health checks executed across all workspaces (
                  {snapshot.monitoringPulse.checksLast1h.toLocaleString()} in the last hour).
                </p>
              </div>
              <span className="admin-period-label">Latest 12 checks</span>
            </div>

            <div className="admin-table-scroll" tabIndex={0}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Owner</th>
                    <th>Status</th>
                    <th>HTTP Code</th>
                    <th>Latency</th>
                    <th>Checked</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.monitoringPulse.recentChecks.map((check) => (
                    <tr key={check.id}>
                      <td>
                        <strong>{check.serviceName}</strong>
                        {check.error && <span>{check.error}</span>}
                      </td>
                      <td>{check.ownerName}</td>
                      <td>
                        <span
                          className={`admin-badge ${
                            check.status === 'success'
                              ? 'admin-badge--online'
                              : 'admin-badge--offline'
                          }`}
                        >
                          {check.status}
                        </span>
                      </td>
                      <td>{check.statusCode ?? '—'}</td>
                      <td>
                        {check.responseTime !== null
                          ? `${check.responseTime.toLocaleString()} ms`
                          : '—'}
                      </td>
                      <td>
                        <strong>{formatRelativeTime(check.checkedAt)}</strong>
                        <span>{formatDateTime(check.checkedAt)}</span>
                      </td>
                    </tr>
                  ))}
                  {snapshot.monitoringPulse.recentChecks.length === 0 && (
                    <tr>
                      <td className="admin-empty" colSpan={6}>
                        No checks recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

