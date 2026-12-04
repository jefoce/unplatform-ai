import { describe, expect, it } from 'vitest'

import { slimModels } from '../scripts/engines-smoke-select.mjs'

const MODELS = [
  { id: 'upscale-big', role: 'upscale', extractedBytes: 900 },
  { id: 'upscale-small', role: 'upscale', extractedBytes: 100 },
  { id: 'matting-big', role: 'matting', extractedBytes: 800 },
  { id: 'matting-small', role: 'matting', extractedBytes: 200 },
  { id: 'depth-only', role: 'depth', extractedBytes: 50 },
]

describe('slim engine selection', () => {
  it('keeps the smallest model per role in input order', () => {
    const ids = slimModels(MODELS).map((model) => {
      return model.id
    })

    expect(ids).toEqual(['upscale-small', 'matting-small', 'depth-only'])
  })

  it('returns an empty list for no models', () => {
    expect(slimModels([])).toEqual([])
  })
})
