import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { runLocalTool } from '@/server/jobs/tool-run-local'
import { downloadPaths } from '@/server/paths'
import { readEditStack } from '@/server/repos/edit-stacks'
import { saveGeneration } from '@/server/repos/generations'
import { loadTool, saveTool } from '@/server/repos/tools'
import { probeVideo } from '@/server/tools/video/frames'
import type { RawEncoderParams } from '@/server/tools/video/raw-encoder-args'
import type * as RawFramesModule from '@/server/tools/video/raw-frames'
import type { RawFramesEncoder } from '@/server/tools/video/raw-frames'

import { record } from './helpers/history-records'

const FIXTURE = path.join(process.cwd(), 'tests', 'fixtures', 'media', 'sample.mp4')
const RECORD_ID = '22222222-2222-4222-8222-222222222222'

// Upscale also encodes through raw frames, so the first run needs a valid file.
const encoderState = vi.hoisted(() => {
  return { isEmpty: false }
})

vi.mock('@/server/tools/video/raw-frames', async (importOriginal) => {
  const actual = await importOriginal<typeof RawFramesModule>()

  return {
    ...actual,
    openRawEncoder: (params: RawEncoderParams): RawFramesEncoder => {
      return {
        async write(): Promise<void> {
          return
        },
        async close(): Promise<void> {
          const { copyFile, writeFile } = await import('node:fs/promises')

          if (encoderState.isEmpty) {
            await writeFile(params.outPath, Buffer.alloc(0))

            return
          }

          await copyFile(
            path.join(process.cwd(), 'tests', 'fixtures', 'media', 'sample.mp4'),
            params.outPath,
          )
        },
        async abort(): Promise<void> {
          return Promise.resolve()
        },
      }
    },
  }
})

function newTool(fields: Pick<ToolRecord, 'role' | 'fromVersionId' | 'inputs'>): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    engine: 'builtin',
    source: { recordKind: 'video', recordId: RECORD_ID },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
    ...fields,
  }
}

beforeAll(async () => {
  process.env.UPSCALE_MOCK = '1'
  process.env.MATTING_MOCK = '1'

  const target = downloadPaths(RECORD_ID).video
  const info = await probeVideo(FIXTURE)
  const base = record({ id: RECORD_ID, createdAt: '2026-11-20T00:00:00.000Z' })
  const stats = await fs.stat(FIXTURE)

  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.copyFile(FIXTURE, target)

  await saveGeneration({
    ...base,
    output: {
      video: path.basename(target),
      width: info.width,
      height: info.height,
      durationSec: info.durationSec,
      bytes: stats.size,
      hasAlpha: false,
    },
  })
})

afterAll(() => {
  delete process.env.UPSCALE_MOCK
  delete process.env.MATTING_MOCK
})

describe('video output check', () => {
  it('fails a run whose encoder wrote an empty mp4 and leaves the stack alone', async () => {
    const first = newTool({ role: 'upscale_video', fromVersionId: null, inputs: { scale: 2 } })

    await saveTool(first)
    await runLocalTool(first.id, new AbortController().signal)

    const before = await readEditStack(RECORD_ID)

    expect(before).not.toBeNull()

    const stackBefore = before as EditStack

    const second = newTool({
      role: 'remove_background_video',
      fromVersionId: stackBefore.coverId,
      inputs: { modelId: 'u2net', edge: 'soft' },
    })

    await saveTool(second)
    encoderState.isEmpty = true
    await runLocalTool(second.id, new AbortController().signal)

    const failed = await loadTool(second.id)
    const after = await readEditStack(RECORD_ID)

    expect(failed?.status).toBe('failed')
    expect(after?.coverId).toBe(stackBefore.coverId)
    expect(after?.versions.length).toBe(stackBefore.versions.length)

    expect(
      after?.versions.some((version) => {
        return version.toolId === second.id
      }),
    ).toBe(false)
  })
})
