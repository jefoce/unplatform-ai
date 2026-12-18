import { describe, expect, it } from 'vitest'

import { EditStackSchema } from '../src/core/schemas/edit-stack'
import { ImageRecordSchema } from '../src/core/schemas/image-record'
import { ToolRecordSchema } from '../src/core/schemas/tool-record'

const NOW = '2026-01-01T00:00:00.000Z'
const RECORD_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3400'
const OUTPUT_ID = '55555555-5555-4555-8555-555555555555'

describe('image record enum values', () => {
  it('keeps a valid price source and maps future image enum values to unknown', () => {
    const parsed = ImageRecordSchema.parse({
      id: RECORD_ID,
      createdAt: NOW,
      updatedAt: NOW,
      status: 'future-status',
      provider: 'future-provider',
      preset: { id: 'p', title: 'Preset', slug: 'p' },
      input: {
        presetId: 'p',
        prompt: 'A test image',
        count: 1,
        aspectRatio: '1:1',
        resolution: null,
        quality: 'future-quality',
        background: 'future-background',
        references: [],
        maskMode: { regions: [], transport: 'future-transport' },
        seed: null,
      },
      outputs: [
        {
          id: OUTPUT_ID,
          index: 0,
          status: 'saved',
          file: 'image.png',
          mediaType: 'future/media',
          width: 10,
          height: 10,
          bytes: 10,
          favorite: false,
        },
      ],
      seedUsed: null,
      cost: {
        currency: 'USD',
        unit: 'future-unit',
        estimatedUsd: null,
        actualUsd: null,
        priceSource: 'local',
        billed: null,
      },
    })

    expect(parsed.status).toBe('unknown')
    expect(parsed.provider).toBe('unknown')
    expect(parsed.input.quality).toBe('unknown')
    expect(parsed.input.background).toBe('unknown')
    expect(parsed.input.maskMode?.transport).toBe('unknown')
    expect(parsed.outputs[0]).toMatchObject({ mediaType: 'unknown' })
    expect(parsed.cost.unit).toBe('unknown')
    expect(parsed.cost.priceSource).toBe('local')
  })
})

describe('tool record enum values', () => {
  it('keeps future tool record enum values as unknown', () => {
    const parsed = ToolRecordSchema.parse({
      id: RECORD_ID,
      createdAt: NOW,
      updatedAt: NOW,
      role: 'future-role',
      engine: 'future-engine',
      source: { recordKind: 'future-record-kind', recordId: 'record-1' },
      origin: { kind: 'tool', tool: 'future-tool', options: {} },
      destination: 'future-destination',
      inputs: { scale: 2 },
      binding: {
        provider: 'future-provider',
        endpointId: null,
        modelId: 'future-model',
        pricing: { mode: 'future-mode', usd: 0 },
      },
      status: 'future-status',
      cost: { currency: 'USD', estimatedUsd: null, actualUsd: null, priceSource: 'future-price' },
      outputs: [{ index: 0, kind: 'future-kind', file: 'out.mp4', role: 'future-output-role' }],
      outcome: 'future-outcome',
    })

    expect(parsed.role).toBe('unknown')
    expect(parsed.engine).toBe('unknown')
    expect(parsed.source).toMatchObject({ recordKind: 'unknown' })
    expect(parsed.origin?.tool).toBe('unknown')
    expect(parsed.destination).toBe('unknown')
    expect(parsed.binding?.provider).toBe('unknown')
    expect(parsed.binding?.pricing.mode).toBe('unknown')
    expect(parsed.status).toBe('unknown')
    expect(parsed.cost.priceSource).toBe('unknown')
    expect(parsed.outputs[0]).toMatchObject({ kind: 'unknown', role: 'unknown' })
    expect(parsed.outcome).toBe('unknown')
  })
})

describe('edit stack enum values', () => {
  it('keeps a future edit version status as unknown', () => {
    const parsed = EditStackSchema.parse({
      recordId: 'record-1',
      coverId: 'version-1',
      versions: [
        {
          id: 'version-1',
          parentId: null,
          toolId: 'tool-1',
          file: 'version-1.png',
          width: 10,
          height: 10,
          hasAlpha: false,
          label: 'V1',
          createdAt: NOW,
          status: 'future-status',
        },
      ],
    })

    expect(parsed.versions[0]?.status).toBe('unknown')
  })
})
