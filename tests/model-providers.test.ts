import { describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { MODEL_PROVIDERS } from '@/server/tools/onnx/model-providers.generated.mjs'

const UNMEASURED_DARWIN = ['birefnet-lite', 'isnet-general-use', 'u2net'] as const

describe('model providers', () => {
  it('matches the built-in model manifest', () => {
    const fromManifest = Object.fromEntries(
      BUILTIN_MODELS.filter((model) => {
        return model.providers !== undefined
      }).map((model) => {
        return [model.id, model.providers]
      }),
    )

    expect(MODEL_PROVIDERS).toEqual(fromManifest)
  })

  it('keeps unmeasured darwin models on cpu', () => {
    for (const id of UNMEASURED_DARWIN) {
      expect(MODEL_PROVIDERS[id]?.darwin).toEqual({ provider: 'cpu' })
    }
  })
})
