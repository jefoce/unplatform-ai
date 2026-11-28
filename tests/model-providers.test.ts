import { describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { MODEL_PROVIDERS } from '@/server/tools/onnx/model-providers.generated.mjs'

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
})
