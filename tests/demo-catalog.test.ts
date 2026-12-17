import { describe, expect, it } from 'vitest'

import videoModelsFixture from '../docs/protocol/upai-1/fixtures/models-video.json'
import { UpaiModelListSchema } from '../src/core/protocol/upai'
import type { DemoCapabilities, DemoCustomModel } from '../src/core/schemas/demo-fixtures'
import { demoModels } from '../src/server/providers/mock/custom-models'

const BASE_MODEL = UpaiModelListSchema.parse(videoModelsFixture).data[0]

if (BASE_MODEL === undefined) {
  throw new Error('models-video fixture is empty')
}

const MINIMAX_MODEL: DemoCustomModel = {
  kind: 'video',
  presetId: 'minimax-h3-scale',
  title: 'MiniMax H3',
}

const MINIMAX_CAPABILITIES: DemoCapabilities = {
  frames: { start: true, end: false, start_required: false, end_required: false },
  references: {
    image: { max: 2, required: 0 },
    video: { max: 0, required: 0 },
    audio: { max: 0, required: 0 },
  },
  duration: { min: 4, max: 15, default: 5, step: 1 },
  fps: 24,
}

describe('demoModels capability merge', () => {
  it('keeps the base capabilities when no override is set', () => {
    const [model] = demoModels(BASE_MODEL, [MINIMAX_MODEL])

    expect(model?.id).toBe('minimax-h3-scale')
    expect(model?.capabilities).toEqual(BASE_MODEL.capabilities)
  })

  it('changes only the overridden fields', () => {
    const [model] = demoModels(BASE_MODEL, [
      { ...MINIMAX_MODEL, capabilities: MINIMAX_CAPABILITIES },
    ])

    expect(model?.capabilities.frames).toEqual(MINIMAX_CAPABILITIES.frames)
    expect(model?.capabilities.references).toEqual(MINIMAX_CAPABILITIES.references)
    expect(model?.capabilities.duration).toEqual(MINIMAX_CAPABILITIES.duration)
    expect(model?.capabilities.fps).toBe(24)
    expect(model?.capabilities.resolutions).toEqual(BASE_MODEL.capabilities.resolutions)
    expect(model?.capabilities.prompt).toEqual(BASE_MODEL.capabilities.prompt)
  })

  it('does not mutate the base capabilities', () => {
    demoModels(BASE_MODEL, [{ ...MINIMAX_MODEL, capabilities: MINIMAX_CAPABILITIES }])

    expect(BASE_MODEL.capabilities.frames?.start_required).toBe(true)
  })

  it('replaces arrays instead of merging them', () => {
    const resolutions = ['999p']

    const [model] = demoModels(BASE_MODEL, [{ ...MINIMAX_MODEL, capabilities: { resolutions } }])

    expect(model?.capabilities.resolutions).toEqual(resolutions)
  })
})
