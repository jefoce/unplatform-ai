import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'
import { removeConnection } from '@/features/settings/remove-connection'

const mocks = vi.hoisted(() => {
  return { saveSecrets: vi.fn() }
})

vi.mock('@/lib/api/settings', () => {
  return { saveSecrets: mocks.saveSecrets }
})

vi.mock('@/lib/api/connections', () => {
  return { refreshAfterKeyChange: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: vi.fn().mockResolvedValue(true) }
})

beforeEach(() => {
  mocks.saveSecrets.mockReset()
})

describe('disconnect', () => {
  it('leaves a key alone that the environment sets', async () => {
    const keys = {
      OPENROUTER_API_KEY: { set: true, source: 'keychain', hint: null },
      OPENROUTER_MANAGEMENT_KEY: { set: true, source: 'env', hint: null },
    } as Record<SecretName, SecretKeyStatus>

    await removeConnection({
      name: 'OpenRouter',
      message: '',
      keys,
      secrets: ['OPENROUTER_API_KEY', 'OPENROUTER_MANAGEMENT_KEY'],
    })

    expect(mocks.saveSecrets).toHaveBeenCalledWith({ OPENROUTER_API_KEY: null })
  })
})
