import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type {
  DashboardActivityItem,
  DashboardCheckStatus,
} from '../types/dashboard'
import './DataTable.css'

interface DashboardRecentActivityProps {
  activity: DashboardActivityItem[]
}

type ActivitySortColumn = 'serviceName' | 'status' | 'statusCode' | 'responseTime' | 'checkedAt'
type SortDirection = 'asc' | 'desc'

const statusLabels: Record<DashboardCheckStatus, string> = {
  success: 'Success',
  failed: 'Failed',
  timeout: 'Timeout',
  error: 'Error',
}

function removeControlCharacters(value: string): string {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : character
  }).join('')
}

function formatCheckedAt(value: string): string {
  const checkedAt = new Date(value)

  if (Number.isNaN(checkedAt.getTime())) {
    return 'Time unavailable'
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(checkedAt)
}

function getSafeErrorMessage(value: string): string {
  const firstLine = value.split(/\r?\n/, 1)[0] ?? ''
  const safeMessage = removeControlCharacters(firstLine)
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[target URL]')
    .replace(/\b(password|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[redacted]')
    .replace(/\s+/g, ' ')
    .trim()

  if (!safeMessage) {
    return 'No additional details are available.'
  }

  const maxLength = 140
  return safeMessage.length > maxLength
    ? `${safeMessage.slice(0, maxLength - 1).trimEnd()}…`
    : safeMessage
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

export function DashboardRecentActivity({
  activity,
}: DashboardRecentActivityProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | DashboardCheckStatus>('all')
  const [serviceFilter, setServiceFilter] = useState<string>('all')
  const [sortColumn, setSortColumn] = useState<ActivitySortColumn>('checkedAt')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const serviceOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of activity) {
      if (!map.has(item.serviceId)) {
        map.set(item.serviceId, item.serviceName)
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
  }, [activity])

  const filteredAndSorted = useMemo(() => {
    const normalizedQuery = search.trim().toLowerCase()

    const filtered = activity.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false
      }
      if (serviceFilter !== 'all' && item.serviceId !== serviceFilter) {
        return false
      }
      if (normalizedQuery) {
        const haystack = [
          item.serviceName,
          statusLabels[item.status],
          item.statusCode !== null ? String(item.statusCode) : '',
          item.error ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(normalizedQuery)) {
          return false
        }
      }
      return true
    })

    const sorted = [...filtered]
    sorted.sort((left, right) => {
      let comparison = 0
      switch (sortColumn) {
        case 'serviceName':
          comparison = left.serviceName.localeCompare(right.serviceName)
          break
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
      return sortDirection === 'asc' ? comparison : -comparison
    })

    return sorted
  }, [activity, search, serviceFilter, sortColumn, sortDirection, statusFilter])

  const pageCount = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredAndSorted.slice(start, start + pageSize)
  }, [currentPage, filteredAndSorted, pageSize])

  const hasFilters =
    search.trim().length > 0 || statusFilter !== 'all' || serviceFilter !== 'all'

  const toggleSort = (column: ActivitySortColumn) => {
    if (sortColumn === column) {
      setSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortColumn(column)
      setSortDirection(column === 'checkedAt' ? 'desc' : 'asc')
    }
    setPage(1)
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setServiceFilter('all')
    setPage(1)
  }

  const startIndex =
    filteredAndSorted.length === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const endIndex = Math.min(currentPage * pageSize, filteredAndSorted.length)

  return (
    <section
      className="wp-table-panel activity-panel"
      aria-labelledby="recent-activity-title"
    >
      <div className="wp-table-header">
        <div>
          <h2 id="recent-activity-title">Recent activity</h2>
          <p>Recorded checks across your workspace services.</p>
        </div>
        <span className="wp-table-muted">
          {filteredAndSorted.length.toLocaleString()} of{' '}
          {activity.length.toLocaleString()} checks
        </span>
      </div>

      {activity.length === 0 ? (
        <div className="activity-empty-state" role="status">
          <span className="activity-empty-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M3 12h4l2.2-5 4.2 10 2.1-5H21" />
            </svg>
          </span>
          <h3>No recent checks</h3>
          <p>Monitoring activity will appear here when services are checked.</p>
        </div>
      ) : (
        <>
          <div className="wp-table-toolbar">
            <div className="wp-table-search">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="4.5" />
                <path d="m12 12 4 4" />
              </svg>
              <label className="visually-hidden" htmlFor="dashboard-activity-search">
                Search recent activity
              </label>
              <input
                id="dashboard-activity-search"
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.currentTarget.value)
                  setPage(1)
                }}
                placeholder="Search service, code, or error"
              />
            </div>

            <div className="wp-table-filters">
              <label className="wp-table-filter-field">
                <span>Status</span>
                <select
                  aria-label="Filter recent activity by status"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(
                      event.currentTarget.value as 'all' | DashboardCheckStatus,
                    )
                    setPage(1)
                  }}
                >
                  <option value="all">All statuses</option>
                  <option value="success">Success</option>
                  <option value="failed">Failed</option>
                  <option value="timeout">Timeout</option>
                  <option value="error">Error</option>
                </select>
              </label>

              {serviceOptions.length > 1 && (
                <label className="wp-table-filter-field">
                  <span>Service</span>
                  <select
                    aria-label="Filter recent activity by service"
                    value={serviceFilter}
                    onChange={(event) => {
                      setServiceFilter(event.currentTarget.value)
                      setPage(1)
                    }}
                  >
                    <option value="all">All services</option>
                    {serviceOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="wp-table-filter-field">
                <span>Rows</span>
                <select
                  className="wp-table-rows-select"
                  aria-label="Recent activity rows per page"
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.currentTarget.value))
                    setPage(1)
                  }}
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </label>

              {hasFilters && (
                <button
                  type="button"
                  className="wp-table-clear-btn"
                  onClick={clearFilters}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <div className="wp-table-empty" role="status">
              No recent checks match your search or filters.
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
                        onClick={() => toggleSort('serviceName')}
                      >
                        Service
                        <SortIcon
                          active={sortColumn === 'serviceName'}
                          direction={sortColumn === 'serviceName' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('status')}
                      >
                        Status
                        <SortIcon
                          active={sortColumn === 'status'}
                          direction={sortColumn === 'status' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('statusCode')}
                      >
                        HTTP Code
                        <SortIcon
                          active={sortColumn === 'statusCode'}
                          direction={sortColumn === 'statusCode' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('responseTime')}
                      >
                        Response
                        <SortIcon
                          active={sortColumn === 'responseTime'}
                          direction={sortColumn === 'responseTime' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('checkedAt')}
                      >
                        Checked
                        <SortIcon
                          active={sortColumn === 'checkedAt'}
                          direction={sortColumn === 'checkedAt' ? sortDirection : 'desc'}
                        />
                      </button>
                    </th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((item) => {
                    const errorText =
                      item.status !== 'success' && item.error?.trim()
                        ? getSafeErrorMessage(item.error)
                        : null

                    return (
                      <tr key={item.id}>
                        <th scope="row">
                          <Link
                            className="wp-table-service-link"
                            to={`/services/${encodeURIComponent(item.serviceId)}`}
                          >
                            {item.serviceName}
                          </Link>
                        </th>
                        <td data-label="Status">
                          <span className={`wp-table-pill wp-table-pill--${item.status}`}>
                            <span className="wp-table-pill-dot" aria-hidden="true" />
                            {statusLabels[item.status]}
                          </span>
                        </td>
                        <td className="wp-table-mono" data-label="HTTP Code">
                          {item.statusCode ?? '—'}
                        </td>
                        <td className="wp-table-mono" data-label="Response">
                          {item.responseTime === null
                            ? '—'
                            : `${item.responseTime.toLocaleString()} ms`}
                        </td>
                        <td className="wp-table-muted" data-label="Checked">
                          <time dateTime={item.checkedAt}>
                            {formatCheckedAt(item.checkedAt)}
                          </time>
                        </td>
                        <td data-label="Details" data-span="full">
                          {errorText ? (
                            <span className="wp-table-error-text" title={errorText}>
                              {errorText}
                            </span>
                          ) : (
                            <span className="wp-table-muted">Healthy response</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="wp-table-footer" aria-live="polite">
            <span>
              {filteredAndSorted.length > 0
                ? `Showing ${startIndex}–${endIndex} of ${filteredAndSorted.length}`
                : '0 matching checks'}
            </span>
            <div className="wp-table-pagination">
              <button
                type="button"
                className="wp-table-page-btn"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="wp-table-page-indicator">
                Page {currentPage} of {pageCount}
              </span>
              <button
                type="button"
                className="wp-table-page-btn"
                disabled={currentPage >= pageCount}
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

export function DashboardRecentActivitySkeleton() {
  return (
    <section
      className="wp-table-panel activity-panel"
      aria-labelledby="recent-activity-loading-title"
    >
      <div className="wp-table-header">
        <div>
          <h2 id="recent-activity-loading-title">Recent activity</h2>
          <p>Recorded checks across your workspace services.</p>
        </div>
      </div>
      <div
        className="activity-loading-list"
        role="status"
        aria-label="Loading recent activity"
        aria-busy="true"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div className="activity-loading-row" key={index} aria-hidden="true">
            <span className="skeleton-bar skeleton-bar--label" />
            <span className="skeleton-bar skeleton-bar--description" />
          </div>
        ))}
      </div>
    </section>
  )
}
