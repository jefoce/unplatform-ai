// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { OpenRouterConnectStatus } from '@/core/api/connections'
import type { SecretStatus } from '@/core/types'
import { useOpenRouterConnect } from '@/features/settings/use-openrouter-connect'

interface Mocks {
  status: OpenRouterConnectStatus | null
}

const mocks = vi.hoisted((): Mocks => {
  return { status: null }
})

vi.mock('@/lib/api/connections', () => {
  return {
    fetchOpenRouterConnect: () => {
      return Promise.resolve(mocks.status)
    },
    refreshAfterKeyChange: vi.fn(),
    startOpenRouterConnect: vi.fn(),
    cancelOpenRouterConnect: vi.fn(),
  }
})

const WAITING: OpenRouterConnectStatus = { error: null, isWaiting: true, isConnected: false }

/** Long enough for the next poll. */
const POLL = { timeout: 4000 }

interface WrapperProps {
  children: ReactNode
}

function newCache() {
  return new Map()
}

function OwnCache(props: WrapperProps) {
  return <SWRConfig value={{ provider: newCache }}>{props.children}</SWRConfig>
}

/** Waits for the browser, then the server answers with `end`. */
async function endWith(end: OpenRouterConnectStatus): Promise<ReturnType<typeof vi.fn>> {
  const onConnected = vi.fn()

  mocks.status = WAITING

  const { result } = renderHook(
    () => {
      return useOpenRouterConnect({} as SecretStatus, onConnected)
    },
    { wrapper: OwnCache },
  )

  await waitFor(() => {
    expect(result.current.isWaiting).toBe(true)
  })

  mocks.status = end

  await waitFor(() => {
    expect(result.current.isWaiting).toBe(false)
  }, POLL)

  return onConnected
}

afterEach(cleanup)

describe('the end of an OpenRouter sign-in', () => {
  it.each([
    ['the time ran out', null],
    ['it failed', 'refused'],
  ])('keeps typed keys when %s', async (_, error) => {
    const onConnected = await endWith({ error, isWaiting: false, isConnected: false })

    expect(onConnected).not.toHaveBeenCalled()
  })

  it('drops typed keys only after a key was saved', async () => {
    const onConnected = await endWith({ error: null, isWaiting: false, isConnected: true })

    expect(onConnected).toHaveBeenCalledOnce()
  })
})
