import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type {
  DashboardServiceProvider,
  DashboardServiceStatus,
  DashboardUpcomingItem,
} from '../types/dashboard'
import './DataTable.css'

interface DashboardUpcomingChecksProps {
  upcoming: DashboardUpcomingItem[]
}

type UpcomingSortColumn = 'name' | 'provider' | 'status' | 'intervalSeconds' | 'nextCheckAt'
type SortDirection = 'asc' | 'desc'

const providerLabels: Record<DashboardServiceProvider, string> = {
  render: 'Render',
  railway: 'Railway',
  fly: 'Fly.io',
  koyeb: 'Koyeb',
  vercel: 'Vercel',
  custom: 'Custom',
}

const serviceStatusLabels: Record<DashboardServiceStatus, string> = {
  unknown: 'Unknown',
  online: 'Online',
  offline: 'Offline',
  disabled: 'Disabled',
}

function formatNextCheckAt(value: string): string {
  const nextCheckAt = new Date(value)

  if (Number.isNaN(nextCheckAt.getTime())) {
    return 'Time unavailable'
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(nextCheckAt)
}

function formatCheckInterval(intervalSeconds: number): string {
  const secondsPerMinute = 60
  const secondsPerHour = 60 * secondsPerMinute
  const secondsPerDay = 24 * secondsPerHour

  if (intervalSeconds % secondsPerDay === 0) {
    const days = intervalSeconds / secondsPerDay
    return `Every ${days} ${days === 1 ? 'day' : 'days'}`
  }

  if (intervalSeconds % secondsPerHour === 0) {
    const hours = intervalSeconds / secondsPerHour
    return `Every ${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }

  if (intervalSeconds % secondsPerMinute === 0) {
    const minutes = intervalSeconds / secondsPerMinute
    return `Every ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }

  if (intervalSeconds < secondsPerMinute) {
    return `Every ${intervalSeconds} ${intervalSeconds === 1 ? 'second' : 'seconds'}`
  }

  const minutes = Math.floor(intervalSeconds / secondsPerMinute)
  const remainingSeconds = intervalSeconds % secondsPerMinute
  return `Every ${minutes} min ${remainingSeconds} sec`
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

export function DashboardUpcomingChecks({
  upcoming,
}: DashboardUpcomingChecksProps) {
  const enabledUpcoming = useMemo(
    () => upcoming.filter((item) => item.status !== 'disabled'),
    [upcoming],
  )

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | DashboardServiceStatus>('all')
  const [providerFilter, setProviderFilter] = useState<'all' | DashboardServiceProvider>('all')
  const [sortColumn, setSortColumn] = useState<UpcomingSortColumn>('nextCheckAt')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const providerOptions = useMemo(() => {
    const unique = new Set<DashboardServiceProvider>()
    for (const item of enabledUpcoming) {
      unique.add(item.provider)
    }
    return Array.from(unique)
  }, [enabledUpcoming])

  const filteredAndSorted = useMemo(() => {
    const query = search.trim().toLowerCase()

    const filtered = enabledUpcoming.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false
      }
      if (providerFilter !== 'all' && item.provider !== providerFilter) {
        return false
      }
      if (query) {
        const haystack = `${item.name} ${providerLabels[item.provider]} ${serviceStatusLabels[item.status]}`.toLowerCase()
        if (!haystack.includes(query)) {
          return false
        }
      }
      return true
    })

    const sorted = [...filtered]
    sorted.sort((left, right) => {
      let comparison = 0
      switch (sortColumn) {
        case 'name':
          comparison = left.name.localeCompare(right.name)
          break
        case 'provider':
          comparison = left.provider.localeCompare(right.provider)
          break
        case 'status':
          comparison = left.status.localeCompare(right.status)
          break
        case 'intervalSeconds':
          comparison = left.intervalSeconds - right.intervalSeconds
          break
        case 'nextCheckAt':
          comparison =
            new Date(left.nextCheckAt).getTime() -
            new Date(right.nextCheckAt).getTime()
          break
      }
      return sortDirection === 'asc' ? comparison : -comparison
    })

    return sorted
  }, [enabledUpcoming, providerFilter, search, sortColumn, sortDirection, statusFilter])

  const pageCount = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const visibleRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredAndSorted.slice(start, start + pageSize)
  }, [currentPage, filteredAndSorted, pageSize])

  const hasFilters =
    search.trim().length > 0 || statusFilter !== 'all' || providerFilter !== 'all'

  const toggleSort = (column: UpcomingSortColumn) => {
    if (sortColumn === column) {
      setSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortColumn(column)
      setSortDirection('asc')
    }
    setPage(1)
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setProviderFilter('all')
    setPage(1)
  }

  const startIndex =
    filteredAndSorted.length === 0 ? 0 : (currentPage - 1) * pageSize + 1
  const endIndex = Math.min(currentPage * pageSize, filteredAndSorted.length)

  return (
    <section
      className="wp-table-panel upcoming-panel"
      aria-labelledby="upcoming-checks-title"
    >
      <div className="wp-table-header">
        <div>
          <h2 id="upcoming-checks-title">Upcoming checks</h2>
          <p>Scheduled service checks queued for the monitoring runner.</p>
        </div>
        <span className="wp-table-muted">
          {filteredAndSorted.length.toLocaleString()} scheduled
        </span>
      </div>

      {enabledUpcoming.length === 0 ? (
        <div className="upcoming-empty-state" role="status">
          <h3>No upcoming checks</h3>
          <p>Enabled services with a scheduled check will appear here.</p>
        </div>
      ) : (
        <>
          <div className="wp-table-toolbar">
            <div className="wp-table-search">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="4.5" />
                <path d="m12 12 4 4" />
              </svg>
              <label className="visually-hidden" htmlFor="dashboard-upcoming-search">
                Search upcoming checks
              </label>
              <input
                id="dashboard-upcoming-search"
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.currentTarget.value)
                  setPage(1)
                }}
                placeholder="Search service or provider"
              />
            </div>

            <div className="wp-table-filters">
              <label className="wp-table-filter-field">
                <span>Status</span>
                <select
                  aria-label="Filter upcoming checks by status"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(
                      event.currentTarget.value as 'all' | DashboardServiceStatus,
                    )
                    setPage(1)
                  }}
                >
                  <option value="all">All statuses</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>

              {providerOptions.length > 1 && (
                <label className="wp-table-filter-field">
                  <span>Provider</span>
                  <select
                    aria-label="Filter upcoming checks by provider"
                    value={providerFilter}
                    onChange={(event) => {
                      setProviderFilter(
                        event.currentTarget.value as 'all' | DashboardServiceProvider,
                      )
                      setPage(1)
                    }}
                  >
                    <option value="all">All providers</option>
                    {providerOptions.map((provider) => (
                      <option key={provider} value={provider}>
                        {providerLabels[provider]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="wp-table-filter-field">
                <span>Rows</span>
                <select
                  className="wp-table-rows-select"
                  aria-label="Upcoming checks rows per page"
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
              No upcoming checks match your search or filters.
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
                        onClick={() => toggleSort('name')}
                      >
                        Service
                        <SortIcon
                          active={sortColumn === 'name'}
                          direction={sortColumn === 'name' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('provider')}
                      >
                        Provider
                        <SortIcon
                          active={sortColumn === 'provider'}
                          direction={sortColumn === 'provider' ? sortDirection : 'asc'}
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
                        onClick={() => toggleSort('intervalSeconds')}
                      >
                        Interval
                        <SortIcon
                          active={sortColumn === 'intervalSeconds'}
                          direction={
                            sortColumn === 'intervalSeconds' ? sortDirection : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th scope="col">
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleSort('nextCheckAt')}
                      >
                        Next check
                        <SortIcon
                          active={sortColumn === 'nextCheckAt'}
                          direction={sortColumn === 'nextCheckAt' ? sortDirection : 'asc'}
                        />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((item) => (
                    <tr key={item.id}>
                      <th scope="row">
                        <Link
                          className="wp-table-service-link"
                          to={`/services/${encodeURIComponent(item.id)}`}
                        >
                          {item.name}
                        </Link>
                      </th>
                      <td data-label="Provider">
                        <span className="wp-table-provider">
                          {providerLabels[item.provider]}
                        </span>
                      </td>
                      <td data-label="Status">
                        <span className={`wp-table-pill wp-table-pill--${item.status}`}>
                          <span className="wp-table-pill-dot" aria-hidden="true" />
                          {serviceStatusLabels[item.status]}
                        </span>
                      </td>
                      <td data-label="Interval">
                        {formatCheckInterval(item.intervalSeconds)}
                      </td>
                      <td className="wp-table-muted" data-label="Next check" data-span="full">
                        <time dateTime={item.nextCheckAt}>
                          {formatNextCheckAt(item.nextCheckAt)}
                        </time>
                      </td>
                    </tr>
                  ))}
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

export function DashboardUpcomingChecksSkeleton() {
  return (
    <section
      className="wp-table-panel upcoming-panel"
      aria-labelledby="upcoming-checks-loading-title"
    >
      <div className="wp-table-header">
        <div>
          <h2 id="upcoming-checks-loading-title">Upcoming checks</h2>
          <p>Scheduled service checks queued for the monitoring runner.</p>
        </div>
      </div>
      <div
        className="upcoming-loading-list"
        role="status"
        aria-label="Loading upcoming checks"
        aria-busy="true"
      >
        {Array.from({ length: 3 }, (_, index) => (
          <div className="upcoming-loading-row" key={index} aria-hidden="true">
            <span className="skeleton-bar skeleton-bar--label" />
            <span className="skeleton-bar skeleton-bar--description" />
          </div>
        ))}
      </div>
    </section>
  )
}
