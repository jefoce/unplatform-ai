import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { INTERRUPT_SENDING_TEXT } from '@/core/provider-errors/app'
import type { ImageRecord } from '@/core/schemas/image-record'

const ROOT = path.join(os.tmpdir(), `cf-custom-timeout-jobs-${process.pid}-${Date.now()}`)
const IMAGES = path.join(ROOT, 'images')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const { networkError } = await import('@/server/providers/custom/errors')
const { getImage, saveImage } = await import('@/server/repos/images')
const { failImage } = await import('@/server/jobs/image-record')

function timeoutFailure(): Error {
  const error = new Error('slow')

  error.name = 'TimeoutError'

  return error
}

function record(): ImageRecord {
  const now = '2026-01-01T00:00:00.000Z'

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: 'custom',
    source: {
      kind: 'custom',
      instanceId: 'ep1',
      badge: 'CU1',
      presetTitle: 'SDXL',
      workflowName: null,
      endpointLabel: 'Local',
      local: true,
    },
    preset: { id: 'custom.ep1.sdxl', title: 'SDXL', slug: 'custom.ep1.sdxl' },
    input: {
      presetId: 'custom.ep1.sdxl',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: 7,
    },
    submit: { stage: 'sending' },
    outputs: [{ id: randomUUID(), index: 0, status: 'pending' }],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 1,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }
}

beforeAll(async () => {
  await fs.mkdir(IMAGES, { recursive: true })
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(IMAGES, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

describe('custom timeout job records', () => {
  it('marks a custom post-submit timeout as charged unknown', async () => {
    const saved = await saveImage(record())

    await failImage(saved.id, networkError(timeoutFailure(), 'after_submit'))

    const stored = await getImage(saved.id)

    expect(stored?.status).toBe('failed')
    expect(stored?.error).toBe(INTERRUPT_SENDING_TEXT)
    expect(stored?.errorStatus).toBe(0)
    expect(stored?.submit).toBeUndefined()
    expect(stored?.cost.mayHaveBeenCharged).toBe(true)
  })

  it('keeps a custom pre-submit timeout out of the charge warning', async () => {
    const saved = await saveImage(record())

    await failImage(saved.id, networkError(timeoutFailure(), 'before_submit'))

    const stored = await getImage(saved.id)

    expect(stored?.status).toBe('failed')
    expect(stored?.error).toBe('upai:timeout: Request timed out')
    expect(stored?.cost.mayHaveBeenCharged).not.toBe(true)
  })
})
