'use client'

import { useState } from 'react'

import { R2_TOKEN_URL, type R2ConnectResult } from '@/core/api/connections'
import { messageOf } from '@/core/errors'
import type { SecretStatus } from '@/core/types'
import { connectR2, refreshAfterKeyChange } from '@/lib/api/connections'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'
import { useAsyncAction } from '@/lib/use-async-action'
import { useBoolean } from '@/lib/use-boolean'

import { ensureKeyStorage } from './ensure-key-storage'

export async function openCloudflare(url: string): Promise<void> {
  try {
    await platform.openExternal(url)
  } catch (error) {
    toastError(error, 'Could not open Cloudflare')
  }
}

/** The steps from Cloudflare's token page to a working bucket. The token stays in memory only. */
export function useR2Connect(status: SecretStatus) {
  const opened = useBoolean(false)
  const [token, setToken] = useState('')
  const [result, setResult] = useState<R2ConnectResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reset = () => {
    opened.off()
    setToken('')
    setResult(null)
    setError(null)
  }

  const start = async () => {
    opened.on()
    await openCloudflare(R2_TOKEN_URL)
  }

  const changeToken = (value: string) => {
    setToken(value.trim())
    setResult(null)
    setError(null)
  }

  const setup = useAsyncAction(async (accountId: string | null) => {
    setError(null)

    try {
      if (!(await ensureKeyStorage(status))) {
        return
      }

      const next = await connectR2({ token, accountId })

      if (next.status !== 'connected') {
        setResult(next)

        return
      }

      reset()
      await refreshAfterKeyChange()
    } catch (error_) {
      setError(messageOf(error_, 'Could not connect Cloudflare'))
    }
  })

  return {
    isOpen: opened.value,
    token,
    result,
    error,
    isRunning: setup.isRunning,
    start,
    reset,
    changeToken,
    setup: setup.run,
  }
}

export type R2Connection = ReturnType<typeof useR2Connect>
