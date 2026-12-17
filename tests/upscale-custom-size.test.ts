// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'

import { UpaiModelListSchema } from '@/core/protocol/upai'
import { CustomEndpointSchema } from '@/core/schemas/custom-endpoint'
import { upscaleResultLabel } from '@/core/tools/upscale/result-size'
import { panelStateFor } from '@/features/tools/panels/upscale-panel-state'
import { derivedToolEntries } from '@/server/services/custom-tool-availability'

import toolFixture from './fixtures/custom/comfy-fixed-tools-models.json'

const ENDPOINT = CustomEndpointSchema.parse({
  id: 'cu1',
  label: 'CU1',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
})

const MODELS = UpaiModelListSchema.parse(toolFixture).data

function labelOf(state: ReturnType<typeof panelStateFor>): string {
  if (state.resultSize === null) {
    throw new Error('The panel has no result size')
  }

  return upscaleResultLabel(state.resultSize)
}

function customUpscale() {
  const entries = derivedToolEntries({
    endpointId: ENDPOINT.id,
    features: ['tools.v2'],
    models: MODELS,
    reason: null,
  })

  const source = entries.find((entry) => {
    return entry.modelId === 'core-tools-upai.core-upscale-image-7b'
  })

  if (source === undefined) {
    throw new Error('The upscale tool model is missing')
  }

  return source
}

describe('custom upscale result size', () => {
  it('uses the pack sizes and defaults instead of source * scale', () => {
    const state = panelStateFor({
      isVideo: false,
      scale: 2,
      option: null,
      source: customUpscale(),
      sourceSizes: [{ width: 2576, height: 1440 }],
    })

    expect(state.resultSize).toEqual({ width: 2560, height: 1440, cappedFrom: null })
    expect(labelOf(state)).toBe('Result 2560 × 1440')
  })

  it('matches a square source to the declared square size', () => {
    const state = panelStateFor({
      isVideo: false,
      scale: 2,
      option: null,
      source: customUpscale(),
      sourceSizes: [{ width: 1000, height: 1000 }],
    })

    expect(state.resultSize).toEqual({ width: 2048, height: 2048, cappedFrom: null })
  })

  it('says the engine sets the size when the source aspect is not declared', () => {
    const state = panelStateFor({
      isVideo: false,
      scale: 2,
      option: null,
      source: customUpscale(),
      sourceSizes: [{ width: 1600, height: 1200 }],
    })

    expect(state.resultSize).toEqual({ width: null, height: null, cappedFrom: null })
  })

  it('uses chosen resolution and aspect options from the pack sizes', () => {
    const state = panelStateFor({
      isVideo: false,
      scale: 2,
      option: null,
      source: customUpscale(),
      sourceSizes: [{ width: 2576, height: 1440 }],
      optionValues: { resolution: '4K', aspect_ratio: '16:9' },
    })

    expect(state.resultSize).toEqual({ width: 3840, height: 2160, cappedFrom: null })
  })

  it('says the engine sets the size when the pack table cannot answer it', () => {
    const source = { ...customUpscale(), sizeTable: null }

    const state = panelStateFor({
      isVideo: false,
      scale: 2,
      option: null,
      source,
      sourceSizes: [{ width: 2576, height: 1440 }],
    })

    expect(state.resultSize).toEqual({ width: null, height: null, cappedFrom: null })
    expect(labelOf(state)).toBe('Size set by the engine')
  })
})
