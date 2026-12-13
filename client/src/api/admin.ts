import { ApiRequestError, requestJson } from './request'
import type {
  AdminDashboardData,
  AdminLiveSnapshot,
  AdminMonitoringAnalytics,
  AdminOverview,
  AdminPage,
  AdminService,
  AdminEmailSettings,
  AdminUser,
  VisitorAnalytics,
} from '../types/admin'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOverview(value: unknown): value is AdminOverview {
  return (
    isRecord(value) &&
    [
      'totalUsers',
      'activeUsers',
      'adminUsers',
      'totalServices',
      'enabledServices',
      'disabledServices',
      'onlineServices',
      'offlineServices',
    ].every((key) => Number.isInteger(value[key]))
  )
}

function isVisitorAnalytics(value: unknown): value is VisitorAnalytics {
  return (
    isRecord(value) &&
    Number.isInteger(value.days) &&
    Number.isInteger(value.pageViews) &&
    Number.isInteger(value.uniqueVisitors) &&
    Array.isArray(value.daily) &&
    value.daily.every(
      (item) =>
        isRecord(item) &&
        typeof item.date === 'string' &&
        Number.isInteger(item.pageViews) &&
        Number.isInteger(item.visitors),
    ) &&
    Array.isArray(value.topPages) &&
    value.topPages.every(
      (item) =>
        isRecord(item) &&
        typeof item.path === 'string' &&
        Number.isInteger(item.pageViews),
    )
  )
}

function isAdminUser(value: unknown): value is AdminUser {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.email === 'string' &&
    (value.role === 'user' || value.role === 'admin') &&
    typeof value.isActive === 'boolean' &&
    typeof value.createdAt === 'string'
  )
}

function isAdminService(value: unknown): value is AdminService {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.userId === 'string' &&
    typeof value.ownerName === 'string' &&
    typeof value.ownerEmail === 'string' &&
    typeof value.name === 'string' &&
    typeof value.provider === 'string' &&
    typeof value.url === 'string' &&
    typeof value.enabled === 'boolean' &&
    typeof value.status === 'string' &&
    (value.lastCheckedAt === null || typeof value.lastCheckedAt === 'string') &&
    typeof value.createdAt === 'string'
  )
}

function isAdminEmailSettings(value: unknown): value is AdminEmailSettings {
  return (
    isRecord(value) &&
    typeof value.senderName === 'string' &&
    typeof value.senderEmail === 'string' &&
    typeof value.inAppNotificationsEnabled === 'boolean' &&
    typeof value.emailAlertsEnabled === 'boolean' &&
    typeof value.smtpConfigured === 'boolean' &&
    (value.updatedAt === null || typeof value.updatedAt === 'string')
  )
}

function isMonitoringAnalytics(value: unknown): value is AdminMonitoringAnalytics {
  if (!isRecord(value)) {
    return false
  }

  const statuses = value.statusBreakdown
  return (
    Number.isInteger(value.days) &&
    Number.isInteger(value.totalChecks) &&
    Number.isInteger(value.checks24h) &&
    Number.isInteger(value.successfulChecks24h) &&
    Number.isInteger(value.failedChecks24h) &&
    typeof value.uptime24h === 'number' &&
    Number.isFinite(value.uptime24h) &&
    (value.averageResponseTime24h === null ||
      (typeof value.averageResponseTime24h === 'number' &&
        Number.isFinite(value.averageResponseTime24h))) &&
    isRecord(statuses) &&
    ['success', 'failed', 'timeout', 'error'].every((key) =>
      Number.isInteger(statuses[key]),
    ) &&
    Array.isArray(value.dailyChecks) &&
    value.dailyChecks.every(
      (item) =>
        isRecord(item) &&
        typeof item.date === 'string' &&
        Number.isInteger(item.total) &&
        Number.isInteger(item.success) &&
        Number.isInteger(item.failed) &&
        (item.avgResponseTime === null ||
          (typeof item.avgResponseTime === 'number' &&
            Number.isFinite(item.avgResponseTime))),
    ) &&
    Array.isArray(value.providerBreakdown) &&
    value.providerBreakdown.every(
      (item) =>
        isRecord(item) &&
        typeof item.provider === 'string' &&
        Number.isInteger(item.total) &&
        Number.isInteger(item.online) &&
        Number.isInteger(item.offline),
    )
  )
}

function invalidResponse(): ApiRequestError {
  return new ApiRequestError(
    'The WakePulse API returned an unexpected admin response.',
    null,
  )
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || value.success !== true) {
    throw invalidResponse()
  }
  return value
}

function parsePage<T>(
  value: unknown,
  isItem: (item: unknown) => item is T,
): AdminPage<T> {
  const record = requireRecord(value)
  if (
    !Array.isArray(record.items) ||
    !record.items.every(isItem) ||
    !Number.isInteger(record.page) ||
    !Number.isInteger(record.pageSize) ||
    !Number.isInteger(record.total)
  ) {
    throw invalidResponse()
  }

  return {
    items: record.items,
    page: Number(record.page),
    pageSize: Number(record.pageSize),
    total: Number(record.total),
  }
}

export async function getAdminDashboard(
  signal?: AbortSignal,
): Promise<AdminDashboardData> {
  const record = requireRecord(
    await requestJson('/api/admin/overview', { signal }),
  )
  if (
    !isOverview(record.overview) ||
    !isVisitorAnalytics(record.analytics) ||
    !isMonitoringAnalytics(record.monitoring)
  ) {
    throw invalidResponse()
  }
  return {
    overview: record.overview,
    analytics: record.analytics,
    monitoring: record.monitoring,
  }
}

export async function getAdminAnalytics(
  days: number,
  signal?: AbortSignal,
): Promise<VisitorAnalytics> {
  const record = requireRecord(
    await requestJson(`/api/admin/analytics?days=${days}`, { signal }),
  )
  if (!isVisitorAnalytics(record.analytics)) {
    throw invalidResponse()
  }
  return record.analytics
}

export async function getAdminUsers(
  page: number,
  search: string,
  signal?: AbortSignal,
): Promise<AdminPage<AdminUser>> {
  const query = new URLSearchParams({ page: String(page), search })
  return parsePage(
    await requestJson(`/api/admin/users?${query}`, { signal }),
    isAdminUser,
  )
}

export async function updateAdminUser(
  id: string,
  changes: { role?: 'user' | 'admin'; isActive?: boolean },
): Promise<AdminUser> {
  const record = requireRecord(
    await requestJson(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    }),
  )
  if (!isAdminUser(record.user)) {
    throw invalidResponse()
  }
  return record.user
}

export async function getAdminServices(
  page: number,
  search: string,
  signal?: AbortSignal,
): Promise<AdminPage<AdminService>> {
  const query = new URLSearchParams({ page: String(page), search })
  return parsePage(
    await requestJson(`/api/admin/services?${query}`, { signal }),
    isAdminService,
  )
}

export async function updateAdminService(
  id: string,
  enabled: boolean,
): Promise<AdminService> {
  const record = requireRecord(
    await requestJson(`/api/admin/services/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  )
  if (!isAdminService(record.service)) {
    throw invalidResponse()
  }
  return record.service
}

export async function deleteAdminService(id: string): Promise<void> {
  requireRecord(
    await requestJson(`/api/admin/services/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  )
}

export async function getAdminEmailSettings(
  signal?: AbortSignal,
): Promise<AdminEmailSettings> {
  const record = requireRecord(
    await requestJson('/api/admin/email-settings', { signal }),
  )
  if (!isAdminEmailSettings(record.settings)) {
    throw invalidResponse()
  }
  return record.settings
}

export async function saveAdminEmailSettings(input: {
  senderName: string
  senderEmail: string
}): Promise<AdminEmailSettings> {
  const record = requireRecord(
    await requestJson('/api/admin/email-settings', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  )
  if (!isAdminEmailSettings(record.settings)) {
    throw invalidResponse()
  }
  return record.settings
}

export async function saveAdminAlertSettings(input: {
  inAppNotificationsEnabled?: boolean
  emailAlertsEnabled?: boolean
}): Promise<AdminEmailSettings> {
  const record = requireRecord(
    await requestJson('/api/admin/alert-settings', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  )
  if (!isAdminEmailSettings(record.settings)) {
    throw invalidResponse()
  }
  return record.settings
}

export async function sendAdminTestEmail(): Promise<void> {
  requireRecord(
    await requestJson('/api/admin/email-settings/test', {
      method: 'POST',
    }),
  )
}

export interface VisitorMetaPayload {
  visitorId: string
  path: string
  referrer?: string | null
  timezone?: string | null
  language?: string | null
  screen?: string | null
}

export async function trackPageView(payload: VisitorMetaPayload): Promise<void> {
  requireRecord(
    await requestJson('/api/analytics/page-view', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  )
}

export async function sendVisitorHeartbeat(
  payload: VisitorMetaPayload,
): Promise<void> {
  requireRecord(
    await requestJson('/api/analytics/heartbeat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  )
}

export function isLiveSnapshot(value: unknown): value is AdminLiveSnapshot {
  return (
    isRecord(value) &&
    typeof value.generatedAt === 'string' &&
    typeof value.onlineCount === 'number' &&
    typeof value.activeLast15mCount === 'number' &&
    Array.isArray(value.visitors) &&
    Array.isArray(value.authSessions) &&
    isRecord(value.monitoringPulse)
  )
}

export async function getAdminLiveSnapshot(
  signal?: AbortSignal,
): Promise<AdminLiveSnapshot> {
  const record = requireRecord(
    await requestJson('/api/admin/live', { signal }),
  )
  if (!isLiveSnapshot(record.live)) {
    throw invalidResponse()
  }
  return record.live
}

export async function revokeAdminSession(sessionId: string): Promise<void> {
  requireRecord(
    await requestJson(`/api/admin/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),
  )
}
