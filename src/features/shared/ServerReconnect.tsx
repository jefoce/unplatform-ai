'use client'

import { isNil } from 'lodash-es'

import { useServerHealth } from '@/lib/api/health'

/**
 * Full-window reconnect state while the local server restarts.
 */
export function ServerReconnect() {
  const { data, error } = useServerHealth()

  const isOffline = !isNil(error) || (!isNil(data) && !data.ready)

  if (!isOffline) {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 grid place-items-center bg-page text-fg"
    >
      <div className="grid gap-1 text-center">
        <p className="text-sm font-semibold">Reconnecting...</p>
        <p className="text-xs text-fg-2">The local server is restarting.</p>
      </div>
    </div>
  )
}
