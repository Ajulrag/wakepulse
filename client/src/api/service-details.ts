import type {
  ManualCheckStatus,
  MonitoredService,
  ServiceDetailsResponse,
  ServiceSummaryResponse,
} from '../types/service'
import { isMonitoredService } from './services'
import { ApiRequestError, requestJson } from './request'

export interface ServiceCheckHistoryItem {
  id: string
  status: ManualCheckStatus
  statusCode: number | null
  responseTime: number | null
  error: string | null
  checkedAt: string
  createdAt: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isServiceDetailsResponse(value: unknown): value is ServiceDetailsResponse {
  return (
    isRecord(value) &&
    value.success === true &&
    isMonitoredService(value.service)
  )
}

function isCheckStatus(value: unknown): value is ManualCheckStatus {
  return (
    value === 'success' ||
    value === 'failed' ||
    value === 'timeout' ||
    value === 'error'
  )
}

function isCheckHistoryItem(value: unknown): value is ServiceCheckHistoryItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isCheckStatus(value.status) &&
    (value.statusCode === null || typeof value.statusCode === 'number') &&
    (value.responseTime === null || typeof value.responseTime === 'number') &&
    (value.error === null || typeof value.error === 'string') &&
    typeof value.checkedAt === 'string'
  )
}

export async function getServiceDetails(
  serviceId: string,
  signal?: AbortSignal,
): Promise<MonitoredService> {
  const payload = await requestJson(
    `/api/services/${encodeURIComponent(serviceId)}`,
    { method: 'GET', signal },
  )

  if (!isServiceDetailsResponse(payload)) {
    throw new ApiRequestError(
      'The WakePulse API returned an unexpected service response.',
      null,
    )
  }

  return payload.service
}

export async function getServiceSummary(
  serviceId: string,
  window: '24h' | '7d' | '30d' = '7d',
  signal?: AbortSignal,
): Promise<ServiceSummaryResponse['summary']> {
  const payload = await requestJson(
    `/api/services/${encodeURIComponent(serviceId)}/summary?window=${encodeURIComponent(window)}`,
    { method: 'GET', signal },
  )

  if (
    !isRecord(payload) ||
    payload.success === false ||
    !isRecord(payload.summary) ||
    !isRecord(payload.summary.metrics)
  ) {
    throw new ApiRequestError(
      'The WakePulse API returned an unexpected summary response.',
      null,
    )
  }

  return payload.summary as ServiceSummaryResponse['summary']
}

export async function getServiceCheckHistory(
  serviceId: string,
  limit = 50,
  signal?: AbortSignal,
): Promise<ServiceCheckHistoryItem[]> {
  const payload = await requestJson(
    `/api/services/${encodeURIComponent(serviceId)}/checks?limit=${encodeURIComponent(String(limit))}`,
    { method: 'GET', signal },
  )

  if (
    !isRecord(payload) ||
    payload.success !== true ||
    !Array.isArray(payload.checks) ||
    !payload.checks.every(isCheckHistoryItem)
  ) {
    throw new ApiRequestError(
      'The WakePulse API returned an unexpected check history response.',
      null,
    )
  }

  return payload.checks
}
