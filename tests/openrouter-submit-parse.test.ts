import { describe, expect, it, vi } from 'vitest'

import type { GenerationInput } from '../src/core/schemas/generation-record'

vi.mock('server-only', () => {
  return {}
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return 'test-key'
    },
    secretsReady: async () => {},
  }
})

const { getPreset } = await import('@/core/presets')
const { createOpenRouterProvider } = await import('@/server/providers/openrouter/provider')

const preset = getPreset('wan-3.0')

function input(): GenerationInput {
  return {
    presetId: preset.id,
    tab: 'references',
    prompt: 'A cat',
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '1080p',
    quality: null,
    frames: { start: null, end: null },
    references: [],
    seed: null,
  }
}

describe('OpenRouter submit parse', () => {
  it('marks an unparseable 2xx submit as charged_unknown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response('{}', { status: 200 })
      }),
    )

    const provider = createOpenRouterProvider()

    await expect(provider.submit({ preset, input: input(), media: {} })).rejects.toMatchObject({
      kind: 'charged_unknown',
      code: 'charged_unknown',
    })

    vi.unstubAllGlobals()
  })
})
