import { describe, expect, it } from 'vitest'

import allFixture from '../docs/protocol/upai-1/fixtures/models-mask-tools-all.json'
import brushEraserFixture from '../docs/protocol/upai-1/fixtures/models-mask-tools-brush-eraser.json'
import segmentOffFixture from '../docs/protocol/upai-1/fixtures/models-mask-tools-segment-off.json'
import { mapCustomModel } from '../src/core/presets/custom/from-capabilities'
import type { MappedCustomModel } from '../src/core/presets/custom/types'
import type { ImagePreset } from '../src/core/presets/image/types'
import { UpaiModelListSchema } from '../src/core/protocol/upai'
import { MASK_TOOLS_FEATURE } from '../src/core/protocol/upai-masks'
import { type CustomEndpoint, CustomEndpointSchema } from '../src/core/schemas/custom-endpoint'
import { required } from './helpers/required'

const BASE_ENDPOINT = {
  id: 'endpoint-1',
  label: 'Studio PC',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
}

const LAST_HEALTH = {
  protocol: 1,
  serverVersion: '0.1.0',
  maxRunning: 1,
  lanAllowed: false,
  authRequired: false,
  checkedAt: '2026-12-03T00:00:00.000Z',
}

function endpointWithFeatures(features?: string[]): CustomEndpoint {
  return CustomEndpointSchema.parse({
    ...BASE_ENDPOINT,
    lastHealth: features === undefined ? null : { ...LAST_HEALTH, features },
  })
}

function mapFirst(fixture: unknown, endpoint: CustomEndpoint): ImagePreset {
  const model = required(UpaiModelListSchema.parse(fixture).data[0], 'model')
  const result: MappedCustomModel = mapCustomModel({ endpoint, model })

  if (result.preset === null || !('qualities' in result.preset)) {
    throw new Error('Expected an image preset')
  }

  return result.preset
}

describe('custom mask tools mapping', () => {
  it('keeps the tool list when the feature is advertised', () => {
    const preset = mapFirst(brushEraserFixture, endpointWithFeatures([MASK_TOOLS_FEATURE]))

    expect(preset.maskTools).toEqual(['brush', 'eraser'])
  })

  it('drops the tool list when the feature is absent', () => {
    const preset = mapFirst(brushEraserFixture, endpointWithFeatures())

    expect(preset.maskTools).toBeUndefined()
  })

  it('keeps every tool when the model lists none', () => {
    const preset = mapFirst(allFixture, endpointWithFeatures([MASK_TOOLS_FEATURE]))

    expect(preset.maskTools).toBeUndefined()
  })

  it('passes the segment off list through unchanged', () => {
    const preset = mapFirst(segmentOffFixture, endpointWithFeatures([MASK_TOOLS_FEATURE]))

    expect(preset.maskTools).toEqual(['brush', 'ellipse', 'rect', 'eraser', 'invert', 'refine'])
  })
})
