// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resolveSecretAccess, saveSecrets, switchSecretStorage } from '@/lib/api/settings'

const mocks = vi.hoisted(() => {
  return {
    fetch: vi.fn(async () => {
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
    refreshRemoteStatus: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/api/remote', () => {
  return { refreshRemoteStatus: mocks.refreshRemoteStatus }
})

beforeEach(() => {
  mocks.fetch.mockClear()
  mocks.refreshRemoteStatus.mockClear()
  vi.stubGlobal('fetch', mocks.fetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('secret mutations refresh remote status', () => {
  it('refreshes after resolving secret access', async () => {
    await resolveSecretAccess('not-now')

    expect(mocks.refreshRemoteStatus).toHaveBeenCalledTimes(1)
  })

  it('refreshes after switching secret storage', async () => {
    await switchSecretStorage('file')

    expect(mocks.refreshRemoteStatus).toHaveBeenCalledTimes(1)
  })

  it('refreshes after saving secrets', async () => {
    await saveSecrets({ OPENROUTER_API_KEY: 'sk-or-v1-test' })

    expect(mocks.refreshRemoteStatus).toHaveBeenCalledTimes(1)
  })
})
