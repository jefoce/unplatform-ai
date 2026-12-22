import { describe, expect, it } from 'vitest'

import { ImageSubmitSchema } from '../src/core/api/image'
import type { MaskDoc } from '../src/core/mask/areas'
import type { ImageGenerationInput } from '../src/core/schemas/image-record'
import { imageInputFromState } from '../src/features/image-generator/image-submit-input'

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const MASK_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'
const MASK_PNG = 'data:image/png;base64,AA=='

const INPUT: ImageGenerationInput = {
  presetId: 'flux-3-image-klein',
  prompt: 'a cat',
  count: 2,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: null,
  background: null,
  references: [UUID],
  seed: 42,
}

const MASK_DOC: MaskDoc = {
  schemaVersion: 2,
  primaryImageId: UUID,
  primaryVersionId: null,
  areas: [
    {
      id: 'area-one',
      shape: 'brush',
      rect: null,
      maskFile: 'mask-one.png',
      refId: null,
      refVersionId: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
}

const STATE = {
  ...INPUT,
  uploadsById: { [UUID]: { id: UUID, kind: 'image', sourceRecordId: undefined } },
  setPrompt: () => {},
}

const MASK_STATE = {
  ...STATE,
  maskPrimaryImageId: UUID,
  maskDoc: MASK_DOC,
  masks: [MASK_PNG],
  maskSourceRecordId: MASK_ID,
}

const BASE_KEYS = [
  'aspectRatio',
  'background',
  'complexity',
  'count',
  'presetId',
  'prompt',
  'quality',
  'references',
  'resolution',
  'seed',
]

describe('image submit body', () => {
  // Mask keys are optional, so a mask draft sends every schema key and a plain draft omits them.
  it('sends every schema key for a mask draft with a LoRA', () => {
    const local = { preset: null, loras: [{ id: 'lora', strength: 50 }] }
    const body = imageInputFromState({ ...MASK_STATE, local })

    expect(Object.keys(body).sort()).toEqual(Object.keys(ImageSubmitSchema.shape).sort())
    expect(ImageSubmitSchema.safeParse(body).success).toBe(true)
  })

  it('keeps the mask fields when only the doc survives', () => {
    const body = imageInputFromState({ ...STATE, maskDoc: MASK_DOC })

    expect(body.maskDoc).toEqual(MASK_DOC)
    expect(body.maskPrimaryImageId).toBeNull()
  })

  it('omits the mask keys without a mask draft', () => {
    const body = imageInputFromState(STATE)

    expect(Object.keys(body).sort()).toEqual(BASE_KEYS)
    expect(ImageSubmitSchema.safeParse(body).success).toBe(true)
  })

  it('rejects a store-only field at the schema boundary', () => {
    const body = imageInputFromState(STATE)
    const parsed = ImageSubmitSchema.safeParse({ ...body, uploadsById: STATE.uploadsById })

    expect(parsed.success).toBe(false)
  })
})
