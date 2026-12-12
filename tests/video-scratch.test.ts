import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ToolRecord } from '../src/core/schemas/tool-record'
import { resolveToolOutputFile } from '../src/server/jobs/tool-output-files'
import { runLocalTool } from '../src/server/jobs/tool-run-local'
import { downloadPaths, STORAGE_TMP_DIR } from '../src/server/paths'
import { saveGeneration } from '../src/server/repos/generations'
import { loadTool, saveTool } from '../src/server/repos/tools'
import { expectedFrameCount, probeVideo, type VideoInfo } from '../src/server/tools/video/frames'
import { record } from './helpers/history-records'

const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

const RECORD_ID = '22222222-2222-4222-8222-222222222222'

let sourceInfo: VideoInfo

beforeAll(async () => {
  process.env.VIDEO_TOOL_MOCK = '1'

  const target = downloadPaths(RECORD_ID).video

  sourceInfo = await probeVideo(FIXTURE)
  const base = record({ id: RECORD_ID, createdAt: '2026-11-20T00:00:00.000Z' })
  const stats = await fs.stat(FIXTURE)

  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.copyFile(FIXTURE, target)

  await saveGeneration({
    ...base,
    output: {
      video: path.basename(target),
      width: sourceInfo.width,
      height: sourceInfo.height,
      durationSec: sourceInfo.durationSec,
      bytes: stats.size,
      hasAlpha: false,
    },
  })
})

afterAll(async () => {
  delete process.env.VIDEO_TOOL_MOCK
})

describe('video scratch dir', () => {
  it('ignores stale frames left in the record temp dir', async () => {
    const staleDir = path.join(STORAGE_TMP_DIR, RECORD_ID, 'in')
    const extraFrames = 10
    const firstStaleFrame = expectedFrameCount(sourceInfo)

    await fs.mkdir(staleDir, { recursive: true })

    const png = await sharp({
      create: {
        width: sourceInfo.width,
        height: sourceInfo.height,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer()

    for (let index = firstStaleFrame; index < firstStaleFrame + extraFrames; index += 1) {
      const name = `frame-${String(index).padStart(6, '0')}.png`

      await fs.writeFile(path.join(staleDir, name), png)
    }

    const now = new Date().toISOString()
    const id = randomUUID()

    const tool: ToolRecord = {
      id,
      createdAt: now,
      updatedAt: now,
      role: 'upscale_video',
      engine: 'builtin',
      source: { recordKind: 'video', recordId: RECORD_ID },
      inputs: { scale: 2 },
      status: 'queued',
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
      outputs: [],
    }

    await saveTool(tool)
    await runLocalTool(id, new AbortController().signal)

    const saved = await loadTool(id)
    const output = saved?.outputs[0]

    if (isNil(output)) {
      throw new Error('Tool has no output')
    }

    const info = await probeVideo(resolveToolOutputFile(output.file))

    expect(saved?.status).toBe('completed')
    expect(info.durationSec).toBeCloseTo(sourceInfo.durationSec, 1)
  })
})
