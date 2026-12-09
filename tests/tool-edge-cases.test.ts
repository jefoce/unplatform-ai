import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { CLEAN_UP_MAX_SIZE } from '@/core/constants'
import { cleanUpSizeLimitMessage, isCleanUpSizeAllowed } from '@/core/edits/tool-availability'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as SourceModule from '@/server/tools/source'
import type * as ToolsModule from '@/server/repos/tools'
import type * as UploadProbeModule from '@/server/services/upload-probe'
import type * as FramesModule from '@/server/tools/video/frames'

import type * as FixturesModule from './helpers/edit-version-fixtures'
import { record } from './helpers/history-records'

const run = promisify(execFile)

const ROOT = path.join(os.tmpdir(), `tool-edges-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

const MOCK_ENV = ['UPSCALE_MOCK', 'MATTING_MOCK', 'RESTORE_MOCK', 'BLUR_MOCK'] as const
const PREVIOUS_MOCKS = MOCK_ENV.map((name) => {
  return process.env[name]
})

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let stacks: typeof EditStacksModule
let generations: typeof GenerationsModule
let tools: typeof ToolsModule
let runLocalTool: typeof RunLocalModule.runLocalTool
let resolveToolSource: typeof SourceModule.resolveToolSource
let probe: typeof UploadProbeModule.probe
let probeVideo: typeof FramesModule.probeVideo
let expectedFrameCount: typeof FramesModule.expectedFrameCount

interface RunCase {
  role: ToolRecord['role']
  inputs: ToolRecord['inputs']
}

const CLEAR_RUN_CASES: RunCase[] = [
  { role: 'upscale', inputs: { scale: 2 } },
  { role: 'remove_background', inputs: { edge: 'soft' } },
  { role: 'restore', inputs: { kind: 'faces' } },
  { role: 'blur_background', inputs: { strength: 50 } },
]

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  for (const name of MOCK_ENV) {
    process.env[name] = '1'
  }

  fixtures = await import('./helpers/edit-version-fixtures')
  stacks = await import('@/server/repos/edit-stacks')
  generations = await import('@/server/repos/generations')
  tools = await import('@/server/repos/tools')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  resolveToolSource = (await import('@/server/tools/source')).resolveToolSource
  probe = (await import('@/server/services/upload-probe')).probe
  const frames = await import('@/server/tools/video/frames')

  probeVideo = frames.probeVideo
  expectedFrameCount = frames.expectedFrameCount
})

afterAll(async () => {
  for (const [index, name] of MOCK_ENV.entries()) {
    const previous = PREVIOUS_MOCKS[index]

    if (previous === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = previous
    }
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('Clean up size gate', () => {
  it('allows a tiny image, the exact cap and rejects one pixel over', () => {
    expect(isCleanUpSizeAllowed({ width: 32, height: 32 })).toBe(true)
    expect(isCleanUpSizeAllowed(CLEAN_UP_MAX_SIZE)).toBe(true)
    expect(
      isCleanUpSizeAllowed({
        width: CLEAN_UP_MAX_SIZE.width + 1,
        height: CLEAN_UP_MAX_SIZE.height,
      }),
    ).toBe(false)
    expect(cleanUpSizeLimitMessage()).toContain(`${CLEAN_UP_MAX_SIZE.width}×`)
  })
})

describe('image decode edges', () => {
  it('probes a tiny, a 16-bit and a CMYK image to a clear size', async () => {
    const tiny = path.join(ROOT, 'tiny.png')
    const deep = path.join(ROOT, 'deep.png')
    const cmyk = path.join(ROOT, 'cmyk.jpg')

    await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#123456' },
    })
      .png()
      .toFile(tiny)

    await sharp({
      create: { width: 80, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .toColourspace('rgb16')
      .png()
      .toFile(deep)

    await sharp({
      create: { width: 80, height: 60, channels: 3, background: '#ff0000' },
    })
      .toColourspace('cmyk')
      .jpeg()
      .toFile(cmyk)

    await expect(probe(tiny, 'image')).resolves.toEqual({ width: 32, height: 32 })
    await expect(probe(deep, 'image')).resolves.toEqual({ width: 80, height: 60 })
    await expect(probe(cmyk, 'image')).resolves.toEqual({ width: 80, height: 60 })
  })
})

describe('source resolution matrix', () => {
  it('reports a deleted version and a deleted record clearly', async () => {
    const { card } = await fixtures.createThreeVersionStack(ROOT)
    const source = {
      recordKind: 'image' as const,
      recordId: card.recordId,
      outputId: card.outputId,
    }

    await expect(
      resolveToolSource({ record: { source }, fromVersionId: crypto.randomUUID(), kind: 'image' }),
    ).rejects.toThrow('This version no longer exists.')

    await expect(
      resolveToolSource({
        record: { source: { ...source, recordId: crypto.randomUUID() } },
        fromVersionId: null,
        kind: 'image',
      }),
    ).rejects.toThrow('Record not found')
  })

  it('reports an expired record without an output', async () => {
    const generation = record({
      id: crypto.randomUUID(),
      createdAt: '2026-10-20T00:01:00.000Z',
    })

    await generations.saveGeneration({ ...generation, status: 'expired' })

    await expect(
      resolveToolSource({
        record: {
          source: { recordKind: 'video', recordId: generation.id, outputId: undefined },
        },
        fromVersionId: null,
        kind: 'video',
      }),
    ).rejects.toThrow('Video file not found')
  })

  it('rejects a failed source version instead of running on it', async () => {
    const { card, removed } = await fixtures.createThreeVersionStack(ROOT)
    const source = {
      recordKind: 'image' as const,
      recordId: card.recordId,
      outputId: card.outputId,
    }
    const stack = await stacks.readEditStack(card.recordId)

    if (stack === null) {
      throw new Error('Fixture stack missing')
    }

    await stacks.saveEditStack({
      ...stack,
      versions: stack.versions.map((version) => {
        if (version.id !== removed.id) {
          return version
        }

        return { ...version, status: 'failed' }
      }),
    })

    await expect(
      resolveToolSource({ record: { source }, fromVersionId: removed.id, kind: 'image' }),
    ).rejects.toThrow('This version no longer exists.')
  })

  it('carries hasAlpha from a transparent version', async () => {
    const { card, original } = await fixtures.createThreeVersionStack(ROOT)
    const source = {
      recordKind: 'image' as const,
      recordId: card.recordId,
      outputId: card.outputId,
    }
    const stack = await stacks.readEditStack(card.recordId)

    if (stack === null) {
      throw new Error('Fixture stack missing')
    }

    await stacks.saveEditStack({
      ...stack,
      versions: stack.versions.map((version) => {
        if (version.id !== original.id) {
          return version
        }

        return { ...version, hasAlpha: true }
      }),
    })

    const resolved = await resolveToolSource({
      record: { source },
      fromVersionId: original.id,
      kind: 'image',
    })

    expect(resolved.hasAlpha).toBe(true)
  })
})

describe('a transparent source never leaves a run stuck', () => {
  it.each(CLEAR_RUN_CASES)(
    'finishes a $role run',
    async (item) => {
      const { card, original } = await fixtures.createThreeVersionStack(ROOT)
      const stack = await stacks.readEditStack(card.recordId)

      if (stack === null) {
        throw new Error('Fixture stack missing')
      }

      await stacks.saveEditStack({
        ...stack,
        versions: stack.versions.map((version) => {
          if (version.id !== original.id) {
            return version
          }

          return { ...version, hasAlpha: true }
        }),
      })

      const tool = fixtures.toolRecord({
        card,
        role: item.role,
        fromVersionId: original.id,
        inputs: item.inputs,
      })

      await tools.saveTool(tool)
      await runLocalTool(tool.id, new AbortController().signal)

      const saved = await tools.loadTool(tool.id)
      const after = await stacks.readEditStack(card.recordId)

      expect(saved?.status).toBe('completed')
      expect(after?.versions.length).toBeGreaterThanOrEqual(4)
      expect(typeof after?.versions.at(-1)?.hasAlpha).toBe('boolean')
    },
    20_000,
  )
})

describe('video stream edges', () => {
  it('reads a clip with no audio', async () => {
    const fixture = path.join(process.cwd(), 'tests/fixtures/media/sample.mov')
    const info = await probeVideo(fixture)

    expect(info.hasAudio).toBe(false)
    expect(info.fps).toBeGreaterThan(0)
    expect(expectedFrameCount(info)).toBeGreaterThanOrEqual(1)
  })

  it('reads an under one second clip and a variable frame rate clip', async () => {
    const ffmpeg = (await import('ffmpeg-static')).default

    if (ffmpeg === null) {
      throw new Error('ffmpeg-static is not installed')
    }

    const short = path.join(ROOT, 'short.mp4')
    const vfr = path.join(ROOT, 'vfr.mp4')

    await run(ffmpeg, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x120:rate=24',
      '-t',
      '0.5',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      short,
    ])

    await run(ffmpeg, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=160x120:rate=24',
      '-t',
      '1',
      '-vf',
      "select='not(mod(n,4))',setpts=N/24/TB",
      '-fps_mode',
      'vfr',
      vfr,
    ])

    const shortInfo = await probeVideo(short)
    const vfrInfo = await probeVideo(vfr)

    expect(shortInfo.durationSec).toBeLessThan(1)
    expect(shortInfo.fps).toBeGreaterThan(0)
    expect(expectedFrameCount(shortInfo)).toBeGreaterThanOrEqual(1)
    expect(vfrInfo.fps).toBeGreaterThan(0)
    expect(expectedFrameCount(vfrInfo)).toBeGreaterThanOrEqual(1)
  }, 30_000)
})
