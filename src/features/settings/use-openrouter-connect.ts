'use client'

import { useRef } from 'react'
import useSWR from 'swr'

import type { OpenRouterConnectBody, OpenRouterConnectStatus } from '@/core/api/connections'
import { scaled } from '@/core/time-scale'
import type { SecretStatus } from '@/core/types'
import {
  cancelOpenRouterConnect,
  fetchOpenRouterConnect,
  refreshAfterKeyChange,
  startOpenRouterConnect,
} from '@/lib/api/connections'
import { OPENROUTER_CONNECT_KEY } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { ensureKeyStorage } from './ensure-key-storage'

const POLL_MS = scaled(1000)

/** Sign-in to OpenRouter, polled while the browser is open. */
export function useOpenRouterConnect(keys: SecretStatus, onConnected: () => void) {
  const wasWaiting = useRef(false)

  const { data, mutate } = useSWR<OpenRouterConnectStatus>(
    OPENROUTER_CONNECT_KEY,
    fetchOpenRouterConnect,
    {
      // The app-wide limit is longer than the poll, and would swallow most of it.
      dedupingInterval: POLL_MS / 2,
      refreshInterval: (latest) => {
        if (latest?.isWaiting !== true) {
          return 0
        }

        return POLL_MS
      },
      onSuccess: (latest) => {
        if (wasWaiting.current && !latest.isWaiting) {
          // No longer waiting is not enough: a cancel and the time limit end it too.
          if (latest.isConnected) {
            onConnected()
          }

          void refreshAfterKeyChange()
        }

        wasWaiting.current = latest.isWaiting
      },
    },
  )

  const connect = async (body: OpenRouterConnectBody): Promise<void> => {
    try {
      if (!(await ensureKeyStorage(keys))) {
        return
      }

      const { url } = await startOpenRouterConnect(body)

      await platform.openExternal(url)
    } catch (error) {
      toastError(error, 'Could not start the sign-in')
    }

    await mutate()
  }

  const cancel = async (): Promise<void> => {
    try {
      wasWaiting.current = false
      await mutate(await cancelOpenRouterConnect(), { revalidate: false })
      await refreshAfterKeyChange()
    } catch (error) {
      toastError(error, 'Could not cancel')
    }
  }

  return { isWaiting: data?.isWaiting === true, error: data?.error ?? null, connect, cancel }
}
