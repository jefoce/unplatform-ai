// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import useSWR from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSecrets } from '@/features/settings/use-secrets'
import { SECRETS_KEY } from '@/lib/api/swr-keys'

vi.mock('swr', () => {
  return { default: vi.fn(), mutate: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/settings', () => {
  return { fetchSecrets: vi.fn() }
})

vi.mock('@/lib/api/secrets-refresh', () => {
  return { refreshSecretData: vi.fn(async () => {}) }
})

beforeEach(() => {
  vi.mocked(useSWR).mockReturnValue({
    data: undefined,
    isLoading: false,
    mutate: vi.fn(),
  } as never)
})

afterEach(() => {
  cleanup()
})

describe('secrets status polling', () => {
  it('keeps polling while loading with the tab hidden', () => {
    renderHook(() => {
      return useSecrets()
    })

    expect(vi.mocked(useSWR).mock.calls[0]?.[0]).toBe(SECRETS_KEY)

    expect(vi.mocked(useSWR).mock.calls[0]?.[2]).toMatchObject({
      dedupingInterval: 0,
      revalidateOnFocus: false,
      refreshWhenHidden: true,
    })
  })
})
