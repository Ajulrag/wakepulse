import { useEffect, useMemo, useState } from 'react'
import {
  deleteAdminService,
  getAdminAnalytics,
  getAdminDashboard,
  getAdminEmailSettings,
  getAdminServices,
  getAdminUsers,
  saveAdminEmailSettings,
  sendAdminTestEmail,
  updateAdminService,
  updateAdminUser,
} from '../api/admin'
import { ApiRequestError } from '../api/request'
import { AppLayout } from '../components/AppLayout'
import {
  AdminFleetBreakdown,
  AdminPlatformChecksChart,
  AdminVisitorAnalyticsChart,
} from '../components/AdminAnalyticsCharts'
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

type AdminTab = 'overview' | 'users' | 'services' | 'analytics' | 'email'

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

  const pageTitle = useMemo(
    () => ({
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

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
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
                setLoading(true)
                setError('')
              }}
            >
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
            </div>
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {(users?.items ?? []).map((user) => {
                    const isSelf = user.id === currentUserId
                    const busy = pendingId === user.id
                    return (
                      <tr key={user.id}>
                        <td>
                          <strong>{user.name}{isSelf ? ' (you)' : ''}</strong>
                          <span>{user.email}</span>
                        </td>
                        <td>
                          <span className={`admin-badge ${user.role === 'admin' ? 'admin-badge--admin' : ''}`}>
                            {user.role === 'admin' ? 'Admin' : 'User'}
                          </span>
                        </td>
                        <td>
                          <span className={`admin-badge ${user.isActive ? 'admin-badge--active' : 'admin-badge--inactive'}`}>
                            {user.isActive ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td>{formatDate(user.createdAt)}</td>
                        <td>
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
                  {users?.items.length === 0 && (
                    <tr><td className="admin-empty" colSpan={5}>No accounts match your search.</td></tr>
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
            </div>
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Owner</th>
                    <th>Health</th>
                    <th>Monitoring</th>
                    <th>Last checked</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {(services?.items ?? []).map((service) => (
                    <tr key={service.id}>
                      <td>
                        <strong>{service.name}</strong>
                        <span>{service.provider} · {service.url}</span>
                      </td>
                      <td>
                        <strong>{service.ownerName}</strong>
                        <span>{service.ownerEmail || 'Account unavailable'}</span>
                      </td>
                      <td>
                        <span className={`admin-badge admin-badge--${service.status}`}>
                          {service.status}
                        </span>
                      </td>
                      <td>{service.enabled ? 'Enabled' : 'Paused'}</td>
                      <td>{formatDate(service.lastCheckedAt)}</td>
                      <td>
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
                  {services?.items.length === 0 && (
                    <tr><td className="admin-empty" colSpan={6}>No services match your search.</td></tr>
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
                <h2>Service alert emails</h2>
                <p>
                  Alerts are sent to the email address on each service owner’s account.
                  An email is sent when a service goes down and again when it recovers.
                </p>
              </div>
              <span
                className={`admin-badge ${emailSettings?.smtpConfigured ? 'admin-badge--active' : 'admin-badge--inactive'}`}
              >
                {emailSettings?.smtpConfigured ? 'SMTP configured' : 'SMTP needs setup'}
              </span>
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
