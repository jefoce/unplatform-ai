import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import {
  createSubjectExecutor,
  loadSubjectMask,
  pickSubjectModel,
  resolveSubject,
  subjectAvailability,
} from '@/server/tools/blur-background/subject'
import type { MattingExecutor } from '@/server/tools/matting/types'

const ROOT = path.join(os.tmpdir(), `blur-subject-${process.pid}-${Date.now()}`)

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

function mattingModel(id: string, tier: BuiltinModel['tier']): BuiltinModel {
  return {
    id,
    name: 'Matting test model',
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

describe('subject mask cancel', () => {
  it('passes the run signal to the subject executor so cancel aborts inference', async () => {
    await fs.mkdir(ROOT, { recursive: true })

    const source = path.join(ROOT, 'source.png')

    await sharp({ create: { width: 16, height: 16, channels: 4, background: '#808080' } })
      .png()
      .toFile(source)

    const controller = new AbortController()
    let seen: AbortSignal | undefined

    const executor: MattingExecutor = {
      async modelInfo() {
        return { width: 16, height: 16, epUsed: 'test', fit: 'stretch', kernel: 'lanczos3' }
      },
      async runMask(input, params) {
        seen = params?.signal
        controller.abort()

        return {
          width: input.width,
          height: input.height,
          data: new Float32Array(input.width * input.height).fill(1),
        }
      },
      async runMaskBatch() {
        return []
      },
    }

    await loadSubjectMask({ source, reader: { executor }, signal: controller.signal })

    expect(seen).toBe(controller.signal)
    expect(seen?.aborted).toBe(true)
  })
})
