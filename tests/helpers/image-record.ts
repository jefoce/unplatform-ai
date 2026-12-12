import { ImageRecordSchema, type ImageRecord } from '../../src/core/schemas/image-record'

type ImageRecordOverrides = Partial<Omit<ImageRecord, 'input'>> & {
  input?: Partial<ImageRecord['input']>
}

const ISO = '2026-01-01T00:00:00.000Z'

/**
 * One image record with every required field, parsed by its schema.
 * Callers override only the fields their test reads.
 */
export function imageRecord(overrides: ImageRecordOverrides = {}): ImageRecord {
  const { input, ...rest } = overrides

  return ImageRecordSchema.parse({
    id: '11111111-1111-4111-8111-111111111111',
    createdAt: ISO,
    updatedAt: ISO,
    status: 'saving',
    provider: 'openrouter',
    preset: { id: 'custom.ep1.sdxl', title: 'SDXL', slug: 'sdxl' },
    input: {
      presetId: 'custom.ep1.sdxl',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
      ...input,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'fallback',
      billed: false,
    },
    ...rest,
  })
}
