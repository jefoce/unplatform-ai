import { describe, expect, it } from 'vitest'

import { DEMO_FIXTURE_VERSION, DemoFixturesSchema } from '../src/core/schemas/demo-fixtures'

const MINIMAX_CAPABILITIES = {
  frames: { start: true, end: false, start_required: false, end_required: false },
  references: {
    image: { max: 2, required: 0 },
    video: { max: 0, required: 0 },
    audio: { max: 0, required: 0 },
  },
  duration: { min: 4, max: 15, default: 5, step: 1 },
  fps: 24,
}

function fixturesWith(capabilities: unknown) {
  return {
    version: DEMO_FIXTURE_VERSION,
    settings: { secrets: {} },
    generations: [],
    tools: [],
    customEndpoint: {
      badge: 'DEMO',
      title: 'Demo ComfyUI',
      models: [{ kind: 'video', presetId: 'minimax-h3-scale', title: 'MiniMax H3', capabilities }],
      runs: [],
    },
  }
}

describe('demo custom model capabilities schema', () => {
  it('keeps a valid partial capabilities override', () => {
    const result = DemoFixturesSchema.safeParse(fixturesWith(MINIMAX_CAPABILITIES))

    expect(result.success).toBe(true)

    if (!result.success) {
      return
    }

    expect(result.data.customEndpoint.models[0]?.capabilities).toEqual(MINIMAX_CAPABILITIES)
  })

  it('rejects an unknown capabilities key', () => {
    const result = DemoFixturesSchema.safeParse(
      fixturesWith({ ...MINIMAX_CAPABILITIES, unknown_key: true }),
    )

    expect(result.success).toBe(false)
  })

  it('rejects a wrong capabilities field type', () => {
    const result = DemoFixturesSchema.safeParse(fixturesWith({ fps: 'fast' }))

    expect(result.success).toBe(false)
  })
})
