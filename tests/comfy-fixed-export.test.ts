import { describe, expect, it } from 'vitest'

import { canTakeMask, maskTransportForPreset } from '@/core/mask/images'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { toolRoleForModel } from '@/core/tools/tool-types'
import { customToolEntries } from '@/server/services/custom-tool-availability'
import { catalogFromModels } from '@/server/services/model-catalog-custom-entries'

import maskFixture from './fixtures/custom/comfy-fixed-mask-models.json'
import toolFixture from './fixtures/custom/comfy-fixed-tools-models.json'

const FIXED_MASKS = UpaiModelListSchema.parse(maskFixture).data
const FIXED_TOOLS = UpaiModelListSchema.parse(toolFixture).data

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'endpoint-1',
  label: 'Studio PC',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
})

const FEATURES = ['tools.v1', 'tools.v2', 'masks.v2']

describe('a fixed ComfyUI export', () => {
  it('splits tool roles out of the model list into the engine menus', () => {
    expect(FIXED_TOOLS.map(toolRoleForModel)).toEqual(['upscale', 'restore', 'smooth_motion'])

    const { entries, presets } = catalogFromModels({
      endpoint: ENDPOINT,
      video: FIXED_TOOLS.filter((model) => {
        return model.kind === 'video'
      }),
      image: FIXED_TOOLS.filter((model) => {
        return model.kind === 'image'
      }),
      isUnreachable: false,
    })

    expect(entries).toEqual([])
    expect(presets).toEqual([])

    const tools = customToolEntries({
      endpointId: ENDPOINT.id,
      badge: ENDPOINT.badge,
      features: FEATURES,
      models: FIXED_TOOLS,
    })

    expect(
      tools.map((tool) => {
        return [tool.role, tool.kind, tool.engine]
      }),
    ).toEqual([
      ['upscale', 'image', 'custom'],
      ['restore', 'image', 'custom'],
      ['smooth_motion', 'video', 'custom'],
    ])
  })

  it('accepts a declared masks block as a native mask', () => {
    const maskArea = FIXED_MASKS.find((model) => {
      return model.id === 'qwen-2-1-upai.qwen-2-1-mask-areas'
    })

    if (maskArea === undefined) {
      throw new Error('The fixed mask fixture has no mask-areas model')
    }

    const { preset } = mapCustomModel({ endpoint: ENDPOINT, model: maskArea })

    if (preset === null || !('qualities' in preset)) {
      throw new Error('The mask-areas model maps to no image preset')
    }

    expect(preset.maskMax).toBe(8)
    expect(canTakeMask(preset)).toBe(true)
    expect(maskTransportForPreset(preset, 2)).toBe('native-areas')
  })
})
