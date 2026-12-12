import { useState } from 'react'
import { ApiRequestError } from '../api/request'
import { AppLayout } from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import {
  loadWorkspacePreferences,
  saveWorkspacePreferences,
} from '../preferences'
import type { AlertPreferences } from '../types/auth'

export function SettingsPage() {
  const { state, updateAlertPreferences } = useAuth()
  const [settings, setSettings] = useState(loadWorkspacePreferences)
  const [persistenceError, setPersistenceError] = useState<string | null>(null)
  const [alertPending, setAlertPending] = useState<keyof AlertPreferences | null>(null)
  const [alertStatus, setAlertStatus] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)

  const account = state.status === 'authenticated' ? state.user : null
  const alertPreferences = account?.alertPreferences ?? {
    inAppNotifications: true,
    emailAlerts: true,
  }

  const updateSettings = (
    update: Partial<typeof settings>,
  ) => {
    const updatedSettings = { ...settings, ...update }
    setSettings(updatedSettings)

    try {
      saveWorkspacePreferences(updatedSettings)
      setPersistenceError(null)
    } catch {
      setPersistenceError(
        'WakePulse could not save this preference in your browser. The current selection will remain active until you leave this page.',
      )
    }
  }

  const handleAlertToggle = async (
    field: keyof AlertPreferences,
    enabled: boolean,
  ) => {
    if (alertPending !== null) {
      return
    }
    setAlertPending(field)
    setAlertStatus(null)
    try {
      await updateAlertPreferences({ [field]: enabled })
      setAlertStatus({
        tone: 'success',
        text:
          field === 'inAppNotifications'
            ? `In-app notifications ${enabled ? 'enabled' : 'disabled'}.`
            : `Email alerts ${enabled ? 'enabled' : 'disabled'}.`,
      })
    } catch (error: unknown) {
      setAlertStatus({
        tone: 'error',
        text:
          error instanceof ApiRequestError
            ? error.message
            : 'Unable to update alert preferences right now.',
      })
    } finally {
      setAlertPending(null)
    }
  }

  return (
    <AppLayout activePage="settings">
      <div className="page-content">
        <section className="page-heading" aria-labelledby="settings-title">
          <div>
            <p className="eyebrow">WORKSPACE SETTINGS</p>
            <h1 id="settings-title">Preferences</h1>
            <p className="page-description">
              Configure how WakePulse presents monitoring data and delivers service alerts.
            </p>
          </div>
        </section>

        {persistenceError && (
          <p className="settings-save-error" role="alert">
            {persistenceError}
          </p>
        )}

        <section className="dashboard-panel settings-panel" aria-labelledby="settings-account-heading">
          <div className="summary-section-heading">
            <div>
              <h2 id="settings-account-heading">Account</h2>
              <p>Your current signed-in profile.</p>
            </div>
          </div>

          <div className="settings-account-card">
            <div>
              <span className="settings-label">Name</span>
              <strong>{account?.name ?? 'Unavailable'}</strong>
            </div>
            <div>
              <span className="settings-label">Email</span>
              <strong>{account?.email ?? 'Unavailable'}</strong>
            </div>
            <div>
              <span className="settings-label">Role</span>
              <strong>{account?.role ?? 'user'}</strong>
            </div>
          </div>
        </section>

        <section className="dashboard-panel settings-panel" aria-labelledby="settings-alerts-heading">
          <div className="summary-section-heading">
            <div>
              <h2 id="settings-alerts-heading">Alerts &amp; notifications</h2>
              <p>
                Choose whether WakePulse sends outage and recovery alerts to your
                workspace inbox or email ({account?.email ?? 'account email'}).
              </p>
            </div>
          </div>

          {alertStatus && (
            <p
              className={
                alertStatus.tone === 'error'
                  ? 'settings-save-error'
                  : 'settings-alert-notice'
              }
              role={alertStatus.tone === 'error' ? 'alert' : 'status'}
              style={{ margin: '14px 20px 0' }}
            >
              {alertStatus.text}
            </p>
          )}

          <div className="settings-toggle-row">
            <div>
              <strong id="in-app-alerts-label">In-app notifications</strong>
              <p>
                Record outage and recovery alerts in the dashboard notification bell
                when a monitored service changes state.
              </p>
            </div>
            <label className="settings-switch">
              <input
                id="in-app-alerts"
                type="checkbox"
                checked={alertPreferences.inAppNotifications}
                disabled={alertPending !== null || !account}
                aria-labelledby="in-app-alerts-label"
                onChange={(event) =>
                  void handleAlertToggle('inAppNotifications', event.target.checked)
                }
              />
              <span className="settings-slider" aria-hidden="true" />
            </label>
          </div>

          <div className="settings-toggle-row">
            <div>
              <strong id="email-alerts-label">Email alerts</strong>
              <p>
                Send email notifications to {account?.email ?? 'your email address'} when
                a service goes offline or recovers.
              </p>
            </div>
            <label className="settings-switch">
              <input
                id="email-alerts"
                type="checkbox"
                checked={alertPreferences.emailAlerts}
                disabled={alertPending !== null || !account}
                aria-labelledby="email-alerts-label"
                onChange={(event) =>
                  void handleAlertToggle('emailAlerts', event.target.checked)
                }
              />
              <span className="settings-slider" aria-hidden="true" />
            </label>
          </div>
        </section>

        <section className="dashboard-panel settings-panel" aria-labelledby="settings-monitoring-heading">
          <div className="summary-section-heading">
            <div>
              <h2 id="settings-monitoring-heading">Monitoring</h2>
              <p>Default behavior across the monitoring workspace (stored in this browser).</p>
            </div>
          </div>

          <div className="settings-field-group">
            <label className="settings-field-label" htmlFor="default-window">
              Default summary window
            </label>
            <select
              id="default-window"
              value={settings.defaultWindow}
              onChange={(event) => {
                const value = event.target.value
                if (value === '24h' || value === '7d' || value === '30d') {
                  updateSettings({ defaultWindow: value })
                }
              }}
            >
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </div>

          <div className="settings-toggle-row">
            <div>
              <strong id="auto-refresh-label">Auto-refresh dashboard</strong>
              <p>Update service status cards automatically while the page stays open.</p>
            </div>
            <label className="settings-switch">
              <input
                id="auto-refresh"
                type="checkbox"
                checked={settings.autoRefresh}
                aria-labelledby="auto-refresh-label"
                onChange={(event) => updateSettings({ autoRefresh: event.target.checked })}
              />
              <span className="settings-slider" aria-hidden="true" />
            </label>
          </div>

          <div className="settings-toggle-row">
            <div>
              <strong id="compact-cards-label">Compact cards</strong>
              <p>Reduce card padding for a denser dashboard overview.</p>
            </div>
            <label className="settings-switch">
              <input
                id="compact-cards"
                type="checkbox"
                checked={settings.compactCards}
                aria-labelledby="compact-cards-label"
                onChange={(event) => updateSettings({ compactCards: event.target.checked })}
              />
              <span className="settings-slider" aria-hidden="true" />
            </label>
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
