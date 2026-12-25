import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EditStack } from '../src/core/schemas/edit-stack'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { ToolRecord, ToolRecordOutput } from '../src/core/schemas/tool-record'
import { RESTORE_COLOR_EXISTS_MESSAGE } from '../src/core/tools/restore-gate'
import type { ToolRole } from '../src/core/tools/tool-types'
import { resolveToolOutputFile } from '../src/server/jobs/tool-output-files'
import { runLocalTool } from '../src/server/jobs/tool-run-local'
import { captureStderr } from '../src/server/media/ffmpeg'
import { downloadPaths } from '../src/server/paths'
import { readEditStack } from '../src/server/repos/edit-stacks'
import { loadGeneration, saveGeneration } from '../src/server/repos/generations'
import { loadTool, saveTool } from '../src/server/repos/tools'
import { runScratchDirPath } from '../src/server/tools/tool-run-outputs'
import { probeVideo, type VideoInfo } from '../src/server/tools/video/frames'
import { readRawFrames } from '../src/server/tools/video/raw-frames'
import { record } from './helpers/history-records'
import { SMALL_CLIP_COLOR } from './helpers/video-color'

const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

const RECORD_ID = '11111111-1111-4111-8111-111111111111'

interface MakeToolParams {
  role: ToolRole
  recordId: string
  outputId?: string
  inputs: ToolRecord['inputs']
}

beforeAll(async () => {
  process.env.VIDEO_TOOL_MOCK = '1'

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

afterAll(async () => {
  delete process.env.VIDEO_TOOL_MOCK
})

async function makeTool(params: MakeToolParams): Promise<string> {
  const { role, recordId, outputId, inputs } = params
  const now = new Date().toISOString()

  const tool: ToolRecord = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source: { recordKind: 'video', recordId, outputId },
    inputs,
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
  }

  const saved = await saveTool(tool)

  return saved.id
}

async function runTool(id: string, signal: AbortSignal): Promise<ToolRecord> {
  await runLocalTool(id, signal)

  const tool = await loadTool(id)

  if (isNil(tool)) {
    throw new Error('Tool record disappeared')
  }

  return tool
}

function primaryOutput(tool: ToolRecord): ToolRecordOutput {
  const output = tool.outputs[0]

  if (isNil(output)) {
    throw new Error('Tool has no output')
  }

  return output
}

async function outputInfo(tool: ToolRecord): Promise<VideoInfo> {
  return probeVideo(resolveToolOutputFile(primaryOutput(tool).file))
}

async function outputCodec(tool: ToolRecord): Promise<string | null> {
  const stderr = await captureStderr(['-i', resolveToolOutputFile(primaryOutput(tool).file)])
  const match = /Video:\s*([^,\s]+)/.exec(stderr)

  return match?.[1] ?? null
}

async function backgroundPixel(tool: ToolRecord): Promise<[number, number, number]> {
  const sourcePath = resolveToolOutputFile(primaryOutput(tool).file)
  const info = await probeVideo(sourcePath)
  const controller = new AbortController()
  const index = (4 * info.width + 4) * 3

  for await (const frame of readRawFrames({
    sourcePath,
    width: info.width,
    height: info.height,
    color: SMALL_CLIP_COLOR,
    signal: controller.signal,
  })) {
    return [frame[index] ?? -1, frame[index + 1] ?? -1, frame[index + 2] ?? -1]
  }

  throw new Error('Output has no frame')
}

async function stackOf(recordId: string): Promise<EditStack> {
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    throw new Error('Edit stack missing')
  }

  return stack
}

async function recordOf(recordId: string): Promise<GenerationRecord> {
  const record = await loadGeneration(recordId)

  if (isNil(record)) {
    throw new Error('Record missing')
  }

  return record
}

interface UpscaleResultParams {
  id: string
  tool: ToolRecord
  stack: EditStack
  updated: GenerationRecord
  output: ToolRecordOutput
  info: VideoInfo
}

async function assertUpscaleResult(params: UpscaleResultParams): Promise<void> {
  const { id, tool, stack, updated, output, info } = params
  const version = stack.versions[1]
  const edits = updated.edits

  if (isNil(version) || isNil(edits)) {
    throw new Error('Upscale result is incomplete')
  }

  expect(tool.status).toBe('completed')
  expect(tool.progress).toBe(100)
  expect(output.kind).toBe('video')
  expect(output.file.endsWith('.mp4')).toBe(true)
  expect(info.hasAudio).toBe(true)
  expect(info.fps).toBe(24)
  expect(stack.versions).toHaveLength(2)
  expect(stack.coverId).toBe(version.id)
  expect(version.durationSec).toBeCloseTo(1, 1)
  expect(edits.count).toBe(2)
  expect(edits.coverId).toBe(version.id)
  await expect(fs.access(runScratchDirPath(id))).rejects.toThrow()
}

describe('video tools', () => {
  it('upscales frames in mock mode and keeps the source audio', async () => {
    const id = await makeTool({
      role: 'upscale_video',
      recordId: RECORD_ID,
      inputs: { scale: 2 },
    })

    const tool = await runTool(id, new AbortController().signal)
    const stack = await stackOf(RECORD_ID)
    const updated = await recordOf(RECORD_ID)
    const output = primaryOutput(tool)
    const info = await outputInfo(tool)

    await assertUpscaleResult({ id, tool, stack, updated, output, info })
  })

  it('removes the background from a video version onto green', async () => {
    const stack = await stackOf(RECORD_ID)
    const parent = stack.versions[1]

    if (isNil(parent)) {
      throw new Error('Upscale version missing')
    }

    const id = await makeTool({
      role: 'remove_background_video',
      recordId: RECORD_ID,
      outputId: parent.id,
      inputs: { edge: 'soft' },
    })

    const tool = await runTool(id, new AbortController().signal)
    const next = await stackOf(RECORD_ID)
    const output = primaryOutput(tool)
    const info = await outputInfo(tool)

    const version = next.versions.at(-1)

    expect(tool.status).toBe('completed')
    expect(output.file.endsWith('.mp4')).toBe(true)
    expect(info.hasAudio).toBe(true)
    expect(info.hasAlpha).toBe(false)
    expect(await outputCodec(tool)).toBe('h264')
    expect(version?.hasAlpha).toBe(false)
    expect(version?.label).toBe('Remove background (green)')

    const [red, green, blue] = await backgroundPixel(tool)

    expect(red).toBeLessThanOrEqual(8)
    expect(green).toBeGreaterThanOrEqual(247)
    expect(blue).toBeLessThanOrEqual(8)
    expect(version?.parentId).toBe(parent.id)
    expect(next.versions).toHaveLength(3)
  })

  it('fails with the shared model missing error', async () => {
    const previous = process.env.VIDEO_TOOL_MOCK

    delete process.env.VIDEO_TOOL_MOCK

    try {
      const id = await makeTool({
        role: 'upscale_video',
        recordId: RECORD_ID,
        inputs: { scale: 2 },
      })

      const tool = await runTool(id, new AbortController().signal)

      expect(tool.status).toBe('failed')
      expect(tool.error).toMatchObject({ code: 'model_missing' })
    } finally {
      if (previous === undefined) {
        delete process.env.VIDEO_TOOL_MOCK
      } else {
        process.env.VIDEO_TOOL_MOCK = previous
      }
    }
  })

  it('cancels and removes the temp frames', async () => {
    const id = await makeTool({
      role: 'upscale_video',
      recordId: RECORD_ID,
      inputs: { scale: 2 },
    })

    const controller = new AbortController()

    controller.abort()

    const tool = await runTool(id, controller.signal)

    expect(tool.status).toBe('cancelled')
    expect(tool.progress).toBeUndefined()
    await expect(fs.access(runScratchDirPath(id))).rejects.toThrow()
  })
})

describe('video restore', () => {
  it('rejects colorize on a colour video in mock mode and adds no version', async () => {
    const before = (await stackOf(RECORD_ID)).versions.length

    const id = await makeTool({
      role: 'restore_video',
      recordId: RECORD_ID,
      inputs: { kind: 'colorize' },
    })

    const tool = await runTool(id, new AbortController().signal)

    expect(tool.status).toBe('failed')
    expect(tool.error).toBe(RESTORE_COLOR_EXISTS_MESSAGE)
    expect((await stackOf(RECORD_ID)).versions).toHaveLength(before)
  })
})
