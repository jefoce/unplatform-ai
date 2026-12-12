import { describe, expect, it } from 'vitest'

import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import {
  IMAGE_RECORD_STATUSES,
  type ImageRecord,
  type ImageRecordStatus,
  isImageActive,
  isImageActiveStatus,
} from '@/core/schemas/image-record'
import { ACTIVE_STATUSES, isGenerationActiveStatus } from '@/core/types'

import { imageRecord } from './helpers/status-labels'
import { storedRecord } from './helpers/stored-record'

const IMAGE_PENDING = ['submitting', 'saving'] as const
const IMAGE_DONE = ['completed', 'partial', 'failed', 'cancelled'] as const
const GENERATION_DONE = ['completed', 'failed', 'cancelled', 'expired'] as const

function imageWith(status: ImageRecordStatus): ImageRecord {
  return { ...imageRecord(), status }
}

function generationWith(status: JobStatus): GenerationRecord {
  return storedRecord('record-id', { status })
}

describe('image active predicate', () => {
  it.each(IMAGE_PENDING)('treats %s as active', (status) => {
    expect(isImageActiveStatus(status)).toBe(true)
    expect(isImageActive(imageWith(status))).toBe(true)
  })

  it.each(IMAGE_DONE)('treats %s as inactive', (status) => {
    expect(isImageActiveStatus(status)).toBe(false)
    expect(isImageActive(imageWith(status))).toBe(false)
  })

  it('covers every image record status', () => {
    expect([...IMAGE_RECORD_STATUSES].sort()).toEqual([...IMAGE_PENDING, ...IMAGE_DONE].sort())
  })
})

describe('generation active predicate', () => {
  it.each(ACTIVE_STATUSES)('treats %s as active', (status) => {
    expect(isGenerationActiveStatus(status)).toBe(true)
    expect(isGenerationActiveStatus(generationWith(status).status)).toBe(true)
  })

  it.each(GENERATION_DONE)('treats %s as inactive', (status) => {
    expect(isGenerationActiveStatus(status)).toBe(false)
  })
})
