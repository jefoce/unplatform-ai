import { describe, expect, it } from 'vitest'

import {
  SECRET_ACCESS_ACTIONS,
  SECRET_PROBE_STATES,
  SECRET_PROMPT_KINDS,
  SECRET_STORAGE_CHOICES,
  SecretAccessActionSchema,
  SecretAccessBodySchema,
  type SecretProbeResult,
  SecretProbeResultSchema,
  SecretProbeStateSchema,
  SecretPromptSchema,
  SecretStorageBodySchema,
  SecretStorageSchema,
} from '@/core/secrets/keychain-access'

describe('secret access schemas', () => {
  it('accepts every probe state and refuses unknown states', () => {
    for (const state of SECRET_PROBE_STATES) {
      expect(SecretProbeStateSchema.parse(state)).toBe(state)
      expect(SecretProbeResultSchema.parse({ state, names: [] })).toEqual({ state, names: [] })
    }

    expect(SecretProbeStateSchema.safeParse('unknown').success).toBe(false)
  })

  it('accepts storage choices, prompts and access actions', () => {
    for (const storage of SECRET_STORAGE_CHOICES) {
      expect(SecretStorageSchema.parse(storage)).toBe(storage)
    }

    for (const kind of SECRET_PROMPT_KINDS) {
      expect(
        SecretPromptSchema.parse({
          kind,
          os: 'darwin',
          names: ['OPENROUTER_API_KEY'],
          keyType: 'system',
        }).kind,
      ).toBe(kind)
    }

    for (const action of SECRET_ACCESS_ACTIONS) {
      expect(SecretAccessActionSchema.parse(action)).toBe(action)
      expect(SecretAccessBodySchema.parse({ action })).toEqual({ action })
    }

    expect(SecretStorageBodySchema.parse({ storage: 'file' })).toEqual({ storage: 'file' })
  })
})

describe('secret access decisions', () => {
  it('maps probe states and prompts to actions', async () => {
    const { decideAccess } = await import('@/server/secrets/access')

    const base = {
      isOwned: true,
      isDismissedRestore: false,
      isDismissedExplain: false,
      platform: 'darwin' as const,
    }

    expect(
      decideAccess({
        ...base,
        probe: { state: 'has-access', names: ['OPENROUTER_API_KEY'] },
      }),
    ).toMatchObject({ action: 'read', prompt: null, restoreAvailable: false })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'no-keys', names: [] },
      }),
    ).toMatchObject({ action: 'empty', prompt: null, restoreAvailable: false })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'needs-access', names: ['OPENROUTER_API_KEY'] },
      }),
    ).toMatchObject({
      action: 'prompt',
      prompt: {
        kind: 'explain',
        os: 'darwin',
        names: ['OPENROUTER_API_KEY'],
        keyType: 'system',
      },
    })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'failed', names: [], error: 'denied' },
      }),
    ).toMatchObject({
      action: 'failed',
      denied: true,
      loadError: 'denied',
      prompt: null,
    })

    expect(
      decideAccess({
        ...base,
        platform: 'linux',
        probe: { state: 'no-secure-store', names: [] },
      }),
    ).toMatchObject({
      action: 'fallback-file',
      prompt: null,
      requiresFileConsent: true,
      probeState: 'no-secure-store',
    })

    expect(
      decideAccess({
        ...base,
        platform: 'darwin',
        probe: { state: 'no-secure-store', names: [] },
      }),
    ).toMatchObject({
      action: 'failed',
      denied: true,
      prompt: null,
      requiresFileConsent: false,
    })
  })
})

describe('secret access restore decisions', () => {
  it('asks to restore unowned keys and suppresses dismissed prompts', async () => {
    const { decideAccess } = await import('@/server/secrets/access')

    const restoreProbe: SecretProbeResult = {
      state: 'has-access',
      names: ['OPENROUTER_API_KEY', 'OPENROUTER_MANAGEMENT_KEY'],
    }

    const base = {
      probe: restoreProbe,
      isOwned: false,
      platform: 'darwin' as const,
      isDismissedRestore: false,
      isDismissedExplain: false,
    }

    expect(decideAccess(base)).toMatchObject({
      action: 'prompt',
      restoreAvailable: true,
      prompt: {
        kind: 'restore',
        os: 'darwin',
        names: ['OPENROUTER_API_KEY', 'OPENROUTER_MANAGEMENT_KEY'],
        keyType: 'system',
      },
    })

    expect(decideAccess({ ...base, isDismissedRestore: true })).toMatchObject({
      action: 'unavailable',
      prompt: null,
      restoreAvailable: true,
    })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'needs-access', names: ['OPENROUTER_API_KEY'] },
      }).prompt,
    ).toMatchObject({ kind: 'restore', names: ['OPENROUTER_API_KEY'] })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'needs-access', names: [] },
      }),
    ).toMatchObject({
      action: 'prompt',
      restoreAvailable: true,
      prompt: { kind: 'restore', names: [] },
    })

    expect(
      decideAccess({
        ...base,
        isOwned: true,
        probe: { state: 'needs-access', names: [] },
      }),
    ).toMatchObject({
      action: 'prompt',
      prompt: { kind: 'explain', names: [] },
    })

    expect(
      decideAccess({
        ...base,
        isOwned: true,
        isDismissedExplain: true,
        probe: { state: 'needs-access', names: [] },
      }),
    ).toMatchObject({ action: 'unavailable', prompt: null })
  })
})
