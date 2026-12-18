import { randomUUID } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { getPreset } from '@/core/presets'
import { buildPriceInputSchema } from '@/core/validation/video'
import { listGenerations } from '@/server/repos/generations'
import { createGeneration } from '@/server/services/create-generation'
import { loadPriceDraft } from '@/server/services/estimate-generation'

import { input } from './helpers/validation-fixtures'

const submitMocks = vi.hoisted(() => {
  return { startSubmit: vi.fn(async () => {}) }
})

vi.mock('@/server/jobs/submit-queue', () => {
  return { startSubmit: submitMocks.startSubmit }
})

vi.mock('@/server/services/model-catalog', async () => {
  const { findPreset } = await import('@/core/presets')

  return {
    findVideoPresetAny: async (presetId: string) => {
      return findPreset(presetId)
    },
    getModelCatalog: async () => {
      return { entries: [], fetchedAt: '2026-01-01T00:00:00.000Z', toolModelPresetIds: [] }
    },
  }
})

vi.mock('@/server/secrets', () => {
  return { secretsReady: async () => {} }
})

vi.mock('@/server/storage/registry', () => {
  return {
    getObjectStore: () => {
      return null
    },
  }
})

describe('server missing reference validation', () => {
  it('rejects a video submit with the named reference before creating a record', async () => {
    const before = await listGenerations()

    const raw = input({
      references: ['missing-ref'],
      prompt: `missing reference ${randomUUID()}`,
    })

    await expect(createGeneration(raw)).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'Reference 1 is missing. Relink or remove it.',
    })

    expect(submitMocks.startSubmit).not.toHaveBeenCalled()
    expect((await listGenerations()).length).toBe(before.length)
  })

  it('rejects a video estimate with the named reference', async () => {
    const preset = getPreset('wan-3.0')

    const raw = buildPriceInputSchema(preset).parse({
      ...input({ references: ['missing-ref'] }),
      prompt: '',
      seed: null,
    })

    await expect(loadPriceDraft(raw)).rejects.toMatchObject({
      name: 'ValidationError',
      message: 'Reference 1 is missing. Relink or remove it.',
    })
  })
})
