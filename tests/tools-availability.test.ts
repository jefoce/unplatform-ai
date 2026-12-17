import { describe, expect, it } from 'vitest'

import {
  type ToolBinding,
  ToolBindingSchema,
  type ToolCost,
  ToolCostSchema,
  type ToolRecordSource,
  ToolRecordSourceSchema,
  type ToolSource,
  ToolSourceSchema,
  type ToolUploadSource,
  ToolUploadSourceSchema,
} from '@/core/schemas/tool-record'
import {
  type MaskApplyToolInput,
  MaskApplyToolInputSchema,
  type RemoveBackgroundToolInput,
  RemoveBackgroundToolInputSchema,
  type SegmentToolInput,
  SegmentToolInputSchema,
  type ToolInputs,
  type UpscaleToolInput,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import { customToolEntries } from '@/server/services/custom-tool-availability'
import { availableBuiltinTools, listAvailableTools } from '@/server/services/tool-availability'

import { customModel } from './helpers/custom-models'

describe('tool schemas', () => {
  it('parses each input shape', () => {
    const upscale: UpscaleToolInput = { scale: 2 }
    const removeBackground: RemoveBackgroundToolInput = { edge: 'hard' }

    const segment: SegmentToolInput = {
      points: [{ x: 1, y: 2, label: 1 }],
      box: { x1: 1, y1: 2, x2: 3, y2: 4 },
    }

    const maskApply: MaskApplyToolInput = {
      maskIds: ['mask-1'],
      invert: false,
      grow: 0,
      feather: 2,
    }

    const inputs: ToolInputs = upscale

    expect(UpscaleToolInputSchema.safeParse(upscale).success).toBe(true)
    expect(RemoveBackgroundToolInputSchema.safeParse(removeBackground).success).toBe(true)
    expect(SegmentToolInputSchema.safeParse(segment).success).toBe(true)
    expect(MaskApplyToolInputSchema.safeParse(maskApply).success).toBe(true)
    expect(inputs).toEqual(upscale)
  })

  it('parses both sources, the binding and the cost', () => {
    const fromRecord: ToolRecordSource = { recordKind: 'image', recordId: 'record-1' }
    const fromUpload: ToolUploadSource = { uploadId: 'upload-1' }
    const source: ToolSource = fromUpload

    const binding: ToolBinding = {
      provider: 'custom',
      endpointId: 'endpoint-1',
      modelId: 'upscale-x',
      pricing: { mode: 'perRun', usd: 0.1 },
    }

    const cost: ToolCost = {
      currency: 'USD',
      estimatedUsd: 0.1,
      actualUsd: null,
      priceSource: 'unknown',
    }

    expect(ToolRecordSourceSchema.safeParse(fromRecord).success).toBe(true)
    expect(ToolUploadSourceSchema.safeParse(fromUpload).success).toBe(true)
    expect(ToolSourceSchema.safeParse(source).success).toBe(true)
    expect(ToolBindingSchema.safeParse(binding).success).toBe(true)
    expect(ToolCostSchema.safeParse(cost).success).toBe(true)
  })
})

describe('tool availability', () => {
  it('offers a built-in tool while its pack is installed or downloadable', () => {
    const base = {
      role: 'upscale',
      modelId: 'realesr-general-x4v3',
      title: 'Upscaler',
      kind: 'image',
    } as const

    const entries = availableBuiltinTools([
      { ...base, pack: { installed: true, downloadable: false } },
      { ...base, pack: { installed: false, downloadable: true } },
      { ...base, pack: { installed: false, downloadable: false } },
    ])

    expect(entries).toHaveLength(2)
  })

  it('lists a ready custom tool only when the endpoint has the tools feature', () => {
    const models = [customModel({ id: 'upscale-x', name: 'Upscale X', role: 'upscale' })]

    const withFeature = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1'],
      models,
    })

    const withoutFeature = customToolEntries({
      endpointId: 'endpoint-1',
      features: [],
      models,
    })

    expect(withFeature).toHaveLength(1)
    expect(withFeature[0]?.engine).toBe('custom')
    expect(withoutFeature).toEqual([])
  })

  it('returns the built-in image and video tools when the install has no endpoint', async () => {
    const entries = await listAvailableTools()

    expect(
      entries
        .map((entry) => {
          return entry.role
        })
        .sort(),
    ).toEqual([
      'depth_map',
      'depth_map_video',
      'remove_background',
      'remove_background',
      'remove_background',
      'remove_background_video',
      'remove_background_video',
      'remove_background_video',
      'segment',
      'segment',
      'smooth_motion',
      'upscale',
      'upscale',
      'upscale',
      'upscale_video',
      'upscale_video',
      'upscale_video',
    ])

    expect(
      entries.every((entry) => {
        return entry.engine === 'builtin'
      }),
    ).toBe(true)
  })

  it('ignores a model whose role is not a tool role', () => {
    const entries = customToolEntries({
      endpointId: 'endpoint-1',
      features: ['tools.v1'],
      models: [customModel({ id: 'generate-x', name: 'Generator', role: 'generate' })],
    })

    expect(entries).toEqual([])
  })
})
