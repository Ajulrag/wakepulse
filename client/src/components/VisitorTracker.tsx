import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { sendVisitorHeartbeat, trackPageView } from '../api/admin'

function getVisitorId(): string {
  try {
    const storedId = window.sessionStorage.getItem('wakepulse-visitor-id')
    if (storedId) {
      return storedId
    }

    const visitorId = window.crypto.randomUUID()
    window.sessionStorage.setItem('wakepulse-visitor-id', visitorId)
    return visitorId
  } catch {
    return window.crypto.randomUUID()
  }
}

function getClientEnvironmentMeta() {
  let timezone: string | null = null
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    timezone = null
  }

  return {
    referrer: document.referrer || null,
    timezone,
    language: navigator.language || null,
    screen:
      window.screen?.width && window.screen?.height
        ? `${window.screen.width}x${window.screen.height}`
        : null,
  }
}

export function VisitorTracker() {
  const { pathname } = useLocation()
  const previousPath = useRef<string | null>(null)
  const visitorId = useRef<string | null>(null)

  const normalizedPath = pathname.replace(
    /^\/services\/[^/]+$/,
    '/services/:serviceId',
  )

  useEffect(() => {
    if (window.navigator.doNotTrack === '1') {
      return
    }

    visitorId.current ??= getVisitorId()
    const envMeta = getClientEnvironmentMeta()

    if (previousPath.current !== normalizedPath) {
      previousPath.current = normalizedPath

      if (normalizedPath.startsWith('/admin')) {
        void sendVisitorHeartbeat({
          visitorId: visitorId.current,
          path: normalizedPath,
          ...envMeta,
        }).catch(() => undefined)
      } else {
        void trackPageView({
          visitorId: visitorId.current,
          path: normalizedPath,
          ...envMeta,
        }).catch((error: unknown) => {
          console.error('Unable to record WakePulse page view:', error)
        })
      }
    }

    const sendHeartbeatIfVisible = () => {
      if (document.visibilityState !== 'visible' || !visitorId.current) {
        return
      }
      void sendVisitorHeartbeat({
        visitorId: visitorId.current,
        path: normalizedPath,
        ...envMeta,
      }).catch(() => undefined)
    }

    const interval = window.setInterval(sendHeartbeatIfVisible, 30_000)
    document.addEventListener('visibilitychange', sendHeartbeatIfVisible)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', sendHeartbeatIfVisible)
    }
  }, [normalizedPath])

  return null
}
