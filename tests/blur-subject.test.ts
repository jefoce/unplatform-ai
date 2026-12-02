import { describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import {
  createSubjectExecutor,
  pickSubjectModel,
  resolveSubject,
  subjectAvailability,
} from '@/server/tools/blur-background/subject'

function mattingModel(id: string, tier: BuiltinModel['tier']): BuiltinModel {
  return {
    id,
    role: 'matting',
    tier,
    archiveUrl: `https://github.com/jefoce/unplatform-ai/releases/download/models-v1/${id}.tar.zst`,
    archiveBytes: 1,
    extractedBytes: 1,
    archiveSha256: '0'.repeat(64),
    license: 'apache-2.0',
    minFreeMemoryMb: 512,
  }
}

describe('subject model choice', () => {
  it('prefers the Quality tier', () => {
    const fast = mattingModel('u2net', 'fast')
    const balanced = mattingModel('isnet-general-use', 'balanced')
    const quality = mattingModel('birefnet-lite', 'quality')

    expect(pickSubjectModel([fast, balanced, quality])).toEqual(quality)
  })

  it('falls back to Balanced and then Fast', () => {
    const fast = mattingModel('u2net', 'fast')
    const balanced = mattingModel('isnet-general-use', 'balanced')

    expect(pickSubjectModel([fast, balanced])).toEqual(balanced)
    expect(pickSubjectModel([fast])).toEqual(fast)
  })

  it('returns null without a matting model', () => {
    expect(pickSubjectModel([])).toBeNull()
  })

  it('exposes the subject resolution helpers', () => {
    expect(typeof resolveSubject).toBe('function')
    expect(typeof subjectAvailability).toBe('function')
    expect(typeof createSubjectExecutor).toBe('function')
  })
})
