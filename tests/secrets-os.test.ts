import { afterEach, describe, expect, it, vi } from 'vitest'

import { secretsOs } from '@/server/secrets/os'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('secretsOs', () => {
  it.each([
    ['macos', 'darwin'],
    ['darwin', 'darwin'],
    ['windows', 'win32'],
    ['win32', 'win32'],
    ['linux', 'linux'],
    [' linux ', 'linux'],
  ])('maps E2E mock OS %s to %s', (mocked, expected) => {
    vi.stubEnv('E2E', '1')
    vi.stubEnv('E2E_MOCK_OS', mocked)

    expect(secretsOs()).toBe(expected)
  })

  it('falls back to process.platform outside E2E and for unknown values', () => {
    vi.stubEnv('E2E', '0')
    vi.stubEnv('E2E_MOCK_OS', 'linux')

    expect(secretsOs()).toBe(process.platform)

    vi.stubEnv('E2E', '1')
    vi.stubEnv('E2E_MOCK_OS', 'solaris')

    expect(secretsOs()).toBe(process.platform)

    vi.stubEnv('E2E_MOCK_OS', '  ')

    expect(secretsOs()).toBe(process.platform)
  })
})
