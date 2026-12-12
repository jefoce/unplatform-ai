import { mapCustomModel } from '../../src/core/presets/custom/from-capabilities'
import type { ImagePreset } from '../../src/core/presets/image/types'
import { UpaiModelListSchema } from '../../src/core/protocol/upai'
import { CustomEndpointSchema } from '../../src/core/schemas/custom-endpoint'
import packFixture from '../../src/server/providers/mock/models-qwen-mask-pack.json'

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'endpoint-1',
  label: 'Studio PC',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
})

/**
 * Presets from the real Qwen 2.1 pack fixture with its declared capabilities.
 */
const PRESETS = new Map<string, ImagePreset>(
  UpaiModelListSchema.parse(packFixture).data.map((model) => {
    const { preset } = mapCustomModel({ endpoint: ENDPOINT, model })

    if (preset === null || !('qualities' in preset)) {
      throw new Error(`Expected an image preset for ${model.id}`)
    }

    return [model.id, preset]
  }),
)

/**
 * Preset for a pack model id, failing the test when it is missing.
 */
export function packPreset(modelId: string): ImagePreset {
  const preset = PRESETS.get(modelId)

  if (preset === undefined) {
    throw new Error(`Unknown pack model: ${modelId}`)
  }

  return preset
}
