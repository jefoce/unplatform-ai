'use client'

import { useEffect } from 'react'

import { TOOL_APP_CLOSED_REASON } from '@/core/tools/tool-types'
import { listTools } from '@/lib/api/tools'

import { adoptStoppedToolRun } from './tool-run-stopped'

let isHydrated = false

/**
 * Loads builtin runs the boot reconcile stopped or left cancel_unconfirmed, once per session.
 */
export function useStoppedToolRuns(): void {
  useEffect(() => {
    if (isHydrated) {
      return
    }

    isHydrated = true

    void listTools()
      .then((records) => {
        for (const record of records) {
          const isStopped =
            record.status === 'cancel_unconfirmed' ||
            (record.status === 'cancelled' && record.reason === TOOL_APP_CLOSED_REASON)

          const isNoFaces = record.status === 'completed' && record.outcome === 'no-faces'

          if (isStopped || isNoFaces) {
            adoptStoppedToolRun(record)
          }
        }
      })
      .catch(() => {
        // A later mount retries after the server is reachable.
        isHydrated = false
      })
  }, [])
}
