// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useMlx } from '@/features/settings/use-mlx'
import { useModelSites } from '@/features/settings/use-model-sites'
import { SWR_DEFAULTS } from '@/lib/swr-config'

let calls = 0

vi.mock('@/lib/api/mlx', () => {
  return {
    fetchMlxStatus: () => {
      calls += 1

      return Promise.resolve({ engine: { state: 'installed' }, models: [{ state: 'downloading' }] })
    },
  }
})

vi.mock('@/lib/api/model-sites', () => {
  return {
    fetchModelSites: () => {
      calls += 1

      return Promise.resolve({ sites: [{ site: 'civitai', isWaiting: true }] })
    },
  }
})

function provider() {
  return new Map()
}

function wrapper(props: { children: ReactNode }) {
  return <SWRConfig value={{ ...SWR_DEFAULTS, provider }}>{props.children}</SWRConfig>
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('polling under the app-wide request limit', () => {
  it.each([
    ['a download', useMlx],
    ['a sign-in', useModelSites],
  ])('asks about %s far more often than every 10 seconds', async (_name, hook) => {
    vi.useFakeTimers()
    calls = 0
    renderHook(hook as () => unknown, { wrapper })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000)
    })

    expect(calls).toBeGreaterThanOrEqual(6)
  })
})
