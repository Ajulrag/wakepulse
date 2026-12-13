import { useEffect, useMemo, useState } from 'react'
import {
  deleteAdminService,
  getAdminAnalytics,
  getAdminDashboard,
  getAdminEmailSettings,
  getAdminServices,
  getAdminUsers,
  saveAdminAlertSettings,
  saveAdminEmailSettings,
  sendAdminTestEmail,
  updateAdminService,
  updateAdminUser,
} from '../api/admin'
import { ApiRequestError } from '../api/request'
import { AppLayout } from '../components/AppLayout'
import '../components/DataTable.css'
import {
  AdminFleetBreakdown,
  AdminPlatformChecksChart,
  AdminVisitorAnalyticsChart,
} from '../components/AdminAnalyticsCharts'
import { AdminLiveTab } from '../components/AdminLiveTab'
import { useAuth } from '../context/useAuth'
import type {
  AdminDashboardData,
  AdminEmailSettings,
  AdminPage as AdminPageResult,
  AdminService,
  AdminUser,
  VisitorAnalytics,
} from '../types/admin'
import '../App.css'
import './AdminPage.css'

type AdminTab = 'live' | 'overview' | 'users' | 'services' | 'analytics' | 'email'
type UserSortColumn = 'name' | 'role' | 'isActive' | 'createdAt'
type ServiceSortColumn = 'name' | 'ownerName' | 'status' | 'enabled' | 'lastCheckedAt'
type SortDirection = 'asc' | 'desc'

function AdminSortIcon({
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

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.message
  }
  return 'Something went wrong. Please try again.'
}

function formatDate(value: string | null): string {
  if (!value) {
    return 'Not checked yet'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function MetricCard({
  label,
  value,
  detail,
  tone = 'teal',
}: {
  label: string
  value: number
  detail: string
  tone?: 'teal' | 'blue' | 'violet' | 'amber'
}) {
  return (
    <article className={`admin-metric-card admin-metric-card--${tone}`}>
      <span className="admin-metric-label">{label}</span>
      <strong>{value.toLocaleString()}</strong>
      <span className="admin-metric-detail">{detail}</span>
    </article>
  )
}

function AdminPagination({
  data,
  onChange,
}: {
  data: AdminPageResult<unknown>
  onChange: (page: number) => void
}) {
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize))
  return (
    <div className="admin-pagination">
      <span>
        {data.total === 0
          ? 'No records'
          : `Page ${data.page} of ${pageCount} · ${data.total.toLocaleString()} records`}
      </span>
      <div>
        <button
          type="button"
          className="admin-secondary-button"
          disabled={data.page <= 1}
          onClick={() => onChange(data.page - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="admin-secondary-button"
          disabled={data.page >= pageCount}
          onClick={() => onChange(data.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}

export function AdminPage() {
  const { state: authState, refreshUser } = useAuth()
  const [tab, setTab] = useState<AdminTab>('overview')
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null)
  const [users, setUsers] = useState<AdminPageResult<AdminUser> | null>(null)
  const [services, setServices] = useState<AdminPageResult<AdminService> | null>(
    null,
  )
  const [analytics, setAnalytics] = useState<VisitorAnalytics | null>(null)
  const [emailSettings, setEmailSettings] =
    useState<AdminEmailSettings | null>(null)
  const [senderName, setSenderName] = useState('')
  const [senderEmail, setSenderEmail] = useState('')
  const [emailNotice, setEmailNotice] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'admin' | 'user'>('all')
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'suspended'>('all')
  const [userSortColumn, setUserSortColumn] = useState<UserSortColumn>('createdAt')
  const [userSortDirection, setUserSortDirection] = useState<SortDirection>('desc')
  const [serviceHealthFilter, setServiceHealthFilter] = useState<'all' | 'online' | 'offline' | 'disabled' | 'unknown'>('all')
  const [serviceMonitoringFilter, setServiceMonitoringFilter] = useState<'all' | 'enabled' | 'disabled'>('all')
  const [serviceSortColumn, setServiceSortColumn] = useState<ServiceSortColumn>('name')
  const [serviceSortDirection, setServiceSortDirection] = useState<SortDirection>('asc')
  const [analyticsDays, setAnalyticsDays] = useState(14)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const currentUserId =
    authState.status === 'authenticated' ? authState.user.id : ''

  const refreshData = () => {
    setLoading(true)
    setError('')
    setRefreshKey((key) => key + 1)
  }

  const changeSearch = (value: string) => {
    setLoading(true)
    setError('')
    setSearch(value)
    setPage(1)
  }

  const changePage = (value: number) => {
    setLoading(true)
    setError('')
    setPage(value)
  }

  useEffect(() => {
    if (tab === 'live') {
      return
    }

    const controller = new AbortController()

    const load = async () => {
      try {
        if (tab === 'overview') {
          setDashboard(await getAdminDashboard(controller.signal))
        } else if (tab === 'users') {
          setUsers(await getAdminUsers(page, search, controller.signal))
        } else if (tab === 'services') {
          setServices(await getAdminServices(page, search, controller.signal))
        } else if (tab === 'analytics') {
          setAnalytics(
            await getAdminAnalytics(analyticsDays, controller.signal),
          )
        } else {
          const settings = await getAdminEmailSettings(controller.signal)
          if (!controller.signal.aborted) {
            setEmailSettings(settings)
            setSenderName(settings.senderName)
            setSenderEmail(settings.senderEmail)
          }
        }
      } catch (requestError: unknown) {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(requestError))
          if (
            requestError instanceof ApiRequestError &&
            (requestError.status === 401 || requestError.status === 403)
          ) {
            void refreshUser()
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => controller.abort()
  }, [tab, page, search, analyticsDays, refreshKey, refreshUser])

  const filteredUsers = useMemo(() => {
    const list = (users?.items ?? []).filter((user) => {
      if (userRoleFilter !== 'all' && user.role !== userRoleFilter) {
        return false
      }
      if (
        userStatusFilter !== 'all' &&
        user.isActive !== (userStatusFilter === 'active')
      ) {
        return false
      }
      return true
    })

    const sorted = [...list]
    sorted.sort((left, right) => {
      let comparison = 0
      switch (userSortColumn) {
        case 'name':
          comparison = left.name.localeCompare(right.name)
          break
        case 'role':
          comparison = left.role.localeCompare(right.role)
          break
        case 'isActive':
          comparison = Number(left.isActive) - Number(right.isActive)
          break
        case 'createdAt':
          comparison =
            new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
          break
      }
      return userSortDirection === 'asc' ? comparison : -comparison
    })
    return sorted
  }, [userRoleFilter, userSortColumn, userSortDirection, userStatusFilter, users])

  const filteredAdminServices = useMemo(() => {
    const list = (services?.items ?? []).filter((service) => {
      if (serviceHealthFilter !== 'all' && service.status !== serviceHealthFilter) {
        return false
      }
      if (
        serviceMonitoringFilter !== 'all' &&
        service.enabled !== (serviceMonitoringFilter === 'enabled')
      ) {
        return false
      }
      return true
    })

    const sorted = [...list]
    sorted.sort((left, right) => {
      let comparison = 0
      switch (serviceSortColumn) {
        case 'name':
          comparison = left.name.localeCompare(right.name)
          break
        case 'ownerName':
          comparison = left.ownerName.localeCompare(right.ownerName)
          break
        case 'status':
          comparison = left.status.localeCompare(right.status)
          break
        case 'enabled':
          comparison = Number(left.enabled) - Number(right.enabled)
          break
        case 'lastCheckedAt':
          comparison =
            (left.lastCheckedAt ? new Date(left.lastCheckedAt).getTime() : -1) -
            (right.lastCheckedAt ? new Date(right.lastCheckedAt).getTime() : -1)
          break
      }
      return serviceSortDirection === 'asc' ? comparison : -comparison
    })
    return sorted
  }, [
    serviceHealthFilter,
    serviceMonitoringFilter,
    serviceSortColumn,
    serviceSortDirection,
    services,
  ])

  const toggleUserSort = (column: UserSortColumn) => {
    if (userSortColumn === column) {
      setUserSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setUserSortColumn(column)
      setUserSortDirection(column === 'createdAt' ? 'desc' : 'asc')
    }
  }

  const toggleServiceSort = (column: ServiceSortColumn) => {
    if (serviceSortColumn === column) {
      setServiceSortDirection((dir) => (dir === 'asc' ? 'desc' : 'asc'))
    } else {
      setServiceSortColumn(column)
      setServiceSortDirection(column === 'lastCheckedAt' ? 'desc' : 'asc')
    }
  }

  const pageTitle = useMemo(
    () => ({
      live: 'Live monitor',
      overview: 'Overview',
      users: 'Users & accounts',
      services: 'Services',
      analytics: 'Visitor analytics',
      email: 'Alerts & email',
    })[tab],
    [tab],
  )

  const handleUserChange = async (
    user: AdminUser,
    change: { role?: 'user' | 'admin'; isActive?: boolean },
  ) => {
    setPendingId(user.id)
    setError('')
    try {
      await updateAdminUser(user.id, change)
      refreshData()
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
      if (
        requestError instanceof ApiRequestError &&
        (requestError.status === 401 || requestError.status === 403)
      ) {
        void refreshUser()
      }
    } finally {
      setPendingId(null)
    }
  }

  const handleServiceToggle = async (service: AdminService) => {
    setPendingId(service.id)
    setError('')
    try {
      await updateAdminService(service.id, !service.enabled)
      refreshData()
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
      if (
        requestError instanceof ApiRequestError &&
        (requestError.status === 401 || requestError.status === 403)
      ) {
        void refreshUser()
      }
    } finally {
      setPendingId(null)
    }
  }

  const handleServiceDelete = async (service: AdminService) => {
    if (
      !window.confirm(
        `Delete "${service.name}" and its monitoring history? This cannot be undone.`,
      )
    ) {
      return
    }
    setPendingId(service.id)
    setError('')
    try {
      await deleteAdminService(service.id)
      refreshData()
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
      if (
        requestError instanceof ApiRequestError &&
        (requestError.status === 401 || requestError.status === 403)
      ) {
        void refreshUser()
      }
    } finally {
      setPendingId(null)
    }
  }

  const handleSaveEmailSettings = async () => {
    setPendingId('email-settings')
    setError('')
    setEmailNotice('')
    try {
      const settings = await saveAdminEmailSettings({
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
      })
      setEmailSettings(settings)
      setEmailNotice('Sender settings saved.')
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
    } finally {
      setPendingId(null)
    }
  }

  const handleSendTestEmail = async () => {
    setPendingId('email-test')
    setError('')
    setEmailNotice('')
    try {
      await sendAdminTestEmail()
      setEmailNotice('Test email sent to your administrator account.')
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
    } finally {
      setPendingId(null)
    }
  }

  const handleAdminAlertToggle = async (
    field: 'inAppNotificationsEnabled' | 'emailAlertsEnabled',
    enabled: boolean,
  ) => {
    setPendingId(field)
    setError('')
    setEmailNotice('')
    try {
      const settings = await saveAdminAlertSettings({ [field]: enabled })
      setEmailSettings(settings)
      setEmailNotice(
        field === 'inAppNotificationsEnabled'
          ? `Global in-app notifications ${enabled ? 'enabled' : 'disabled'}.`
          : `Global email alerts ${enabled ? 'enabled' : 'disabled'}.`,
      )
    } catch (requestError: unknown) {
      setError(getErrorMessage(requestError))
    } finally {
      setPendingId(null)
    }
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'live', label: 'Live monitor' },
    { id: 'users', label: 'Users & accounts' },
    { id: 'services', label: 'Services' },
    { id: 'analytics', label: 'Visitor analytics' },
    { id: 'email', label: 'Alerts & email' },
  ]

  return (
    <AppLayout activePage="admin">
      <div className="page-content admin-page-content">
        <section className="admin-page-heading">
          <div>
            <p className="eyebrow">WAKEPULSE CONTROL CENTER</p>
            <h1>Administration</h1>
            <p>Manage accounts, monitor services, and understand site activity.</p>
          </div>
          <button
            type="button"
            className="admin-refresh-button"
            onClick={refreshData}
            disabled={loading || pendingId !== null}
          >
            <span aria-hidden="true">↻</span>
            Refresh
          </button>
        </section>

        <nav className="admin-tabs" aria-label="Admin sections">
          {tabs.map((item) => (
            <button
              type="button"
              key={item.id}
              className={tab === item.id ? 'admin-tab admin-tab--active' : 'admin-tab'}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => {
                setTab(item.id)
                setPage(1)
                setSearch('')
                setLoading(item.id !== 'live')
                setError('')
              }}
            >
              {item.id === 'live' && (
                <span className="admin-tab-live-dot" aria-hidden="true" />
              )}
              {item.label}
            </button>
          ))}
        </nav>

        {error && (
          <div className="admin-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={refreshData}>
              Retry
            </button>
          </div>
        )}

        {loading && (
          <div className="admin-loading" role="status" aria-live="polite">
            Loading {pageTitle.toLowerCase()}…
          </div>
        )}

        {tab === 'live' && (
          <AdminLiveTab onAuthError={() => void refreshUser()} />
        )}

        {!loading && tab === 'overview' && dashboard && (
          <>
            <section className="admin-metric-grid" aria-label="Workspace totals">
              <MetricCard
                label="Total accounts"
                value={dashboard.overview.totalUsers}
                detail={`${dashboard.overview.activeUsers} active`}
              />
              <MetricCard
                label="Admin accounts"
                value={dashboard.overview.adminUsers}
                detail="Active administrators"
                tone="violet"
              />
              <MetricCard
                label="Monitored services"
                value={dashboard.overview.totalServices}
                detail={`${dashboard.overview.enabledServices} enabled`}
                tone="blue"
              />
              <MetricCard
                label="Checks (24h)"
                value={dashboard.monitoring.checks24h}
                detail={
                  dashboard.monitoring.checks24h > 0
                    ? `${dashboard.monitoring.uptime24h}% pass rate`
                    : `${dashboard.analytics.uniqueVisitors.toLocaleString()} visitor sessions`
                }
                tone="amber"
              />
            </section>
            <div className="analytics-grid analytics-grid--two">
              <AdminPlatformChecksChart monitoring={dashboard.monitoring} />
              <AdminVisitorAnalyticsChart analytics={dashboard.analytics} />
            </div>
            <AdminFleetBreakdown
              overview={dashboard.overview}
              monitoring={dashboard.monitoring}
            />
            <section className="admin-panel" aria-labelledby="admin-top-pages-title">
              <div className="admin-panel-heading">
                <div>
                  <h2 id="admin-top-pages-title">Popular pages</h2>
                  <p>Top visited routes over the last {dashboard.analytics.days} days</p>
                </div>
                <span className="admin-period-label">
                  {dashboard.analytics.pageViews.toLocaleString()} total views
                </span>
              </div>
              {dashboard.analytics.topPages.length === 0 ? (
                <p className="admin-empty-copy">No visitor activity recorded yet.</p>
              ) : (
                <div className="analytics-bar-list" style={{ marginTop: 16 }}>
                  {dashboard.analytics.topPages.map((item) => {
                    const share =
                      dashboard.analytics.pageViews > 0
                        ? Math.round((item.pageViews / dashboard.analytics.pageViews) * 100)
                        : 0
                    return (
                      <div className="analytics-bar-row" key={item.path}>
                        <div className="analytics-bar-meta">
                          <code className="analytics-bar-name">{item.path}</code>
                          <span className="analytics-bar-numbers">
                            <span>{share}%</span>
                            <strong>{item.pageViews.toLocaleString()}</strong>
                          </span>
                        </div>
                        <div className="analytics-bar-track">
                          <div
                            className="analytics-bar-fill"
                            style={{ width: `${Math.max(4, share)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
            <p className="admin-privacy-note">
              Analytics use temporary anonymous session IDs and normalized page paths.
              IP addresses, account identities, and URL query strings are not stored.
            </p>
          </>
        )}

        {!loading && tab === 'users' && (
          <section className="admin-panel admin-table-panel">
            <div className="admin-panel-heading admin-table-heading">
              <div>
                <h2>Users & accounts</h2>
                <p>Review access, assign administrator roles, or suspend accounts.</p>
              </div>
              <div className="admin-table-controls">
                <label className="admin-search">
                  <span className="sr-only">Search users</span>
                  <input
                    type="search"
                    placeholder="Search name or email"
                    value={search}
                    onChange={(event) => changeSearch(event.target.value)}
                    maxLength={100}
                  />
                </label>
                <label className="admin-filter-select">
                  <span>Role</span>
                  <select
                    aria-label="Filter users by role"
                    value={userRoleFilter}
                    onChange={(event) =>
                      setUserRoleFilter(
                        event.target.value as 'all' | 'admin' | 'user',
                      )
                    }
                  >
                    <option value="all">All roles</option>
                    <option value="admin">Admin</option>
                    <option value="user">User</option>
                  </select>
                </label>
                <label className="admin-filter-select">
                  <span>Status</span>
                  <select
                    aria-label="Filter users by status"
                    value={userStatusFilter}
                    onChange={(event) =>
                      setUserStatusFilter(
                        event.target.value as 'all' | 'active' | 'suspended',
                      )
                    }
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleUserSort('name')}
                      >
                        Account
                        <AdminSortIcon
                          active={userSortColumn === 'name'}
                          direction={userSortColumn === 'name' ? userSortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleUserSort('role')}
                      >
                        Role
                        <AdminSortIcon
                          active={userSortColumn === 'role'}
                          direction={userSortColumn === 'role' ? userSortDirection : 'asc'}
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleUserSort('isActive')}
                      >
                        Status
                        <AdminSortIcon
                          active={userSortColumn === 'isActive'}
                          direction={
                            userSortColumn === 'isActive' ? userSortDirection : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleUserSort('createdAt')}
                      >
                        Joined
                        <AdminSortIcon
                          active={userSortColumn === 'createdAt'}
                          direction={
                            userSortColumn === 'createdAt' ? userSortDirection : 'desc'
                          }
                        />
                      </button>
                    </th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUserId
                    const busy = pendingId === user.id
                    return (
                      <tr key={user.id}>
                        <td data-label="Account">
                          <strong>{user.name}{isSelf ? ' (you)' : ''}</strong>
                          <span>{user.email}</span>
                        </td>
                        <td data-label="Role">
                          <span className={`admin-badge ${user.role === 'admin' ? 'admin-badge--admin' : ''}`}>
                            {user.role === 'admin' ? 'Admin' : 'User'}
                          </span>
                        </td>
                        <td data-label="Status">
                          <span className={`admin-badge ${user.isActive ? 'admin-badge--active' : 'admin-badge--inactive'}`}>
                            {user.isActive ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td data-label="Joined">{formatDate(user.createdAt)}</td>
                        <td data-label="Actions" data-span="full">
                          {isSelf ? (
                            <span className="admin-self-label">Your account</span>
                          ) : (
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="admin-secondary-button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUserChange(user, {
                                    role: user.role === 'admin' ? 'user' : 'admin',
                                  })
                                }
                              >
                                {user.role === 'admin' ? 'Remove admin' : 'Make admin'}
                              </button>
                              <button
                                type="button"
                                className="admin-text-button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUserChange(user, {
                                    isActive: !user.isActive,
                                  })
                                }
                              >
                                {user.isActive ? 'Suspend' : 'Restore'}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {filteredUsers.length === 0 && (
                    <tr><td className="admin-empty" colSpan={5}>No accounts match your search or filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {users && <AdminPagination data={users} onChange={changePage} />}
          </section>
        )}

        {!loading && tab === 'services' && (
          <section className="admin-panel admin-table-panel">
            <div className="admin-panel-heading admin-table-heading">
              <div>
                <h2>All monitored services</h2>
                <p>Pause or remove a service across any customer account.</p>
              </div>
              <div className="admin-table-controls">
                <label className="admin-search">
                  <span className="sr-only">Search services</span>
                  <input
                    type="search"
                    placeholder="Search service, URL, or provider"
                    value={search}
                    onChange={(event) => changeSearch(event.target.value)}
                    maxLength={100}
                  />
                </label>
                <label className="admin-filter-select">
                  <span>Health</span>
                  <select
                    aria-label="Filter admin services by health"
                    value={serviceHealthFilter}
                    onChange={(event) =>
                      setServiceHealthFilter(
                        event.target.value as
                          | 'all'
                          | 'online'
                          | 'offline'
                          | 'disabled'
                          | 'unknown',
                      )
                    }
                  >
                    <option value="all">All health</option>
                    <option value="online">Online</option>
                    <option value="offline">Offline</option>
                    <option value="unknown">Unknown</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </label>
                <label className="admin-filter-select">
                  <span>Monitoring</span>
                  <select
                    aria-label="Filter admin services by monitoring state"
                    value={serviceMonitoringFilter}
                    onChange={(event) =>
                      setServiceMonitoringFilter(
                        event.target.value as 'all' | 'enabled' | 'disabled',
                      )
                    }
                  >
                    <option value="all">All states</option>
                    <option value="enabled">Enabled</option>
                    <option value="disabled">Paused</option>
                  </select>
                </label>
              </div>
            </div>
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleServiceSort('name')}
                      >
                        Service
                        <AdminSortIcon
                          active={serviceSortColumn === 'name'}
                          direction={
                            serviceSortColumn === 'name' ? serviceSortDirection : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleServiceSort('ownerName')}
                      >
                        Owner
                        <AdminSortIcon
                          active={serviceSortColumn === 'ownerName'}
                          direction={
                            serviceSortColumn === 'ownerName'
                              ? serviceSortDirection
                              : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleServiceSort('status')}
                      >
                        Health
                        <AdminSortIcon
                          active={serviceSortColumn === 'status'}
                          direction={
                            serviceSortColumn === 'status' ? serviceSortDirection : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleServiceSort('enabled')}
                      >
                        Monitoring
                        <AdminSortIcon
                          active={serviceSortColumn === 'enabled'}
                          direction={
                            serviceSortColumn === 'enabled' ? serviceSortDirection : 'asc'
                          }
                        />
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="wp-table-sort-btn"
                        onClick={() => toggleServiceSort('lastCheckedAt')}
                      >
                        Last checked
                        <AdminSortIcon
                          active={serviceSortColumn === 'lastCheckedAt'}
                          direction={
                            serviceSortColumn === 'lastCheckedAt'
                              ? serviceSortDirection
                              : 'desc'
                          }
                        />
                      </button>
                    </th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAdminServices.map((service) => (
                    <tr key={service.id}>
                      <td data-label="Service">
                        <strong>{service.name}</strong>
                        <span>{service.provider} · {service.url}</span>
                      </td>
                      <td data-label="Owner">
                        <strong>{service.ownerName}</strong>
                        <span>{service.ownerEmail || 'Account unavailable'}</span>
                      </td>
                      <td data-label="Health">
                        <span className={`admin-badge admin-badge--${service.status}`}>
                          {service.status}
                        </span>
                      </td>
                      <td data-label="Monitoring">{service.enabled ? 'Enabled' : 'Paused'}</td>
                      <td data-label="Last checked">{formatDate(service.lastCheckedAt)}</td>
                      <td data-label="Actions" data-span="full">
                        <div className="admin-row-actions">
                          <button
                            type="button"
                            className="admin-secondary-button"
                            disabled={pendingId === service.id}
                            onClick={() => void handleServiceToggle(service)}
                          >
                            {service.enabled ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            className="admin-text-button admin-text-button--danger"
                            disabled={pendingId === service.id}
                            onClick={() => void handleServiceDelete(service)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredAdminServices.length === 0 && (
                    <tr><td className="admin-empty" colSpan={6}>No services match your search or filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {services && <AdminPagination data={services} onChange={changePage} />}
          </section>
        )}

        {!loading && tab === 'analytics' && analytics && (
          <>
            <section className="admin-analytics-toolbar">
              <div>
                <h2>Anonymous site traffic</h2>
                <p>Visitor sessions are measured without collecting IP addresses or account IDs.</p>
              </div>
              <label>
                <span>Reporting period</span>
                <select
                  value={analyticsDays}
                  onChange={(event) => {
                    setLoading(true)
                    setError('')
                    setAnalyticsDays(Number(event.target.value))
                  }}
                >
                  <option value={7}>Last 7 days</option>
                  <option value={14}>Last 14 days</option>
                  <option value={30}>Last 30 days</option>
                </select>
              </label>
            </section>
            <section className="admin-metric-grid admin-analytics-metrics">
              <MetricCard label="Unique sessions" value={analytics.uniqueVisitors} detail={`Across ${analytics.days} days`} />
              <MetricCard label="Page views" value={analytics.pageViews} detail="Recorded page navigations" tone="blue" />
              <MetricCard label="Tracked pages" value={analytics.topPages.length} detail="Top pages in this period" tone="violet" />
            </section>
            <AdminVisitorAnalyticsChart analytics={analytics} />
            <section className="admin-panel admin-top-pages-panel">
              <div className="admin-panel-heading">
                <div><h2>Most visited pages</h2><p>Aggregated page views for the selected period</p></div>
              </div>
              {analytics.topPages.length === 0 ? (
                <p className="admin-empty-copy">No visitor activity recorded yet.</p>
              ) : (
                <div className="analytics-bar-list" style={{ marginTop: 16 }}>
                  {analytics.topPages.map((item) => {
                    const share =
                      analytics.pageViews > 0
                        ? Math.round((item.pageViews / analytics.pageViews) * 100)
                        : 0
                    return (
                      <div className="analytics-bar-row" key={item.path}>
                        <div className="analytics-bar-meta">
                          <code className="analytics-bar-name">{item.path}</code>
                          <span className="analytics-bar-numbers">
                            <span>{share}%</span>
                            <strong>{item.pageViews.toLocaleString()}</strong>
                          </span>
                        </div>
                        <div className="analytics-bar-track">
                          <div
                            className="analytics-bar-fill"
                            style={{ width: `${Math.max(4, share)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
            <p className="admin-privacy-note">
              Page-view events expire automatically after 90 days. Sessions are held in
              session storage, and the tracker respects the browser’s Do Not Track setting.
            </p>
          </>
        )}

        {!loading && tab === 'email' && (
          <section className="admin-panel admin-email-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Service alert delivery &amp; email</h2>
                <p>
                  Control global in-app notifications and email alerts across all
                  workspaces, and configure the outgoing SMTP sender identity.
                </p>
              </div>
              <span
                className={`admin-badge ${emailSettings?.smtpConfigured ? 'admin-badge--active' : 'admin-badge--inactive'}`}
              >
                {emailSettings?.smtpConfigured ? 'SMTP configured' : 'SMTP needs setup'}
              </span>
            </div>

            <div className="admin-alert-toggles" aria-label="Global alert controls">
              <div className="settings-toggle-row admin-alert-toggle-row">
                <div>
                  <strong id="admin-inapp-toggle-label">Global in-app notifications</strong>
                  <p>
                    Allow service outage and recovery alerts to appear in users’
                    notification bell.
                  </p>
                </div>
                <label className="settings-switch">
                  <input
                    id="admin-inapp-toggle"
                    type="checkbox"
                    checked={emailSettings?.inAppNotificationsEnabled ?? true}
                    disabled={pendingId !== null || !emailSettings}
                    aria-labelledby="admin-inapp-toggle-label"
                    onChange={(event) =>
                      void handleAdminAlertToggle(
                        'inAppNotificationsEnabled',
                        event.target.checked,
                      )
                    }
                  />
                  <span className="settings-slider" aria-hidden="true" />
                </label>
              </div>

              <div className="settings-toggle-row admin-alert-toggle-row">
                <div>
                  <strong id="admin-email-toggle-label">Global email alerts</strong>
                  <p>
                    Send outage and recovery emails when services change state
                    (password reset emails remain active).
                  </p>
                </div>
                <label className="settings-switch">
                  <input
                    id="admin-email-toggle"
                    type="checkbox"
                    checked={emailSettings?.emailAlertsEnabled ?? true}
                    disabled={pendingId !== null || !emailSettings}
                    aria-labelledby="admin-email-toggle-label"
                    onChange={(event) =>
                      void handleAdminAlertToggle(
                        'emailAlertsEnabled',
                        event.target.checked,
                      )
                    }
                  />
                  <span className="settings-slider" aria-hidden="true" />
                </label>
              </div>
            </div>

            <div className="admin-email-form">
              <label>
                <span>Sender name</span>
                <input
                  type="text"
                  value={senderName}
                  onChange={(event) => setSenderName(event.target.value)}
                  maxLength={80}
                  autoComplete="organization"
                  required
                />
              </label>
              <label>
                <span>From email address</span>
                <input
                  type="email"
                  value={senderEmail}
                  onChange={(event) => setSenderEmail(event.target.value)}
                  maxLength={254}
                  autoComplete="email"
                  required
                />
              </label>
              <div className="admin-email-help">
                Use an address authorized by your email provider. SMTP host,
                username, and password remain server-side in <code>server/.env</code>.
              </div>
              {emailNotice && (
                <p className="admin-email-notice" role="status">{emailNotice}</p>
              )}
              <div className="admin-email-actions">
                <button
                  type="button"
                  className="admin-primary-button"
                  disabled={
                    pendingId !== null ||
                    senderName.trim().length < 2 ||
                    senderEmail.trim().length < 3
                  }
                  onClick={() => void handleSaveEmailSettings()}
                >
                  {pendingId === 'email-settings' ? 'Saving…' : 'Save sender settings'}
                </button>
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={
                    pendingId !== null ||
                    !emailSettings?.smtpConfigured ||
                    !emailSettings.senderEmail ||
                    senderName.trim() !== emailSettings.senderName ||
                    senderEmail.trim() !== emailSettings.senderEmail
                  }
                  onClick={() => void handleSendTestEmail()}
                >
                  {pendingId === 'email-test' ? 'Sending…' : 'Send test email'}
                </button>
              </div>
              {emailSettings?.updatedAt && (
                <p className="admin-email-updated">
                  Last saved {formatDate(emailSettings.updatedAt)}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </AppLayout>
  )
}
