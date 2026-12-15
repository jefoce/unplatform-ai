import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { extractBoundaryFrame } from '@/server/media/boundary-frame'
import { getCompatMedia } from '@/server/media/compat'
import { extractFrame, makeTestVideo } from '@/server/media/ffmpeg'
import { ffmpegBinaryName, isRunnableFile } from '@/server/media/ffmpeg-binary'
import { ffmpegThreadedArgs } from '@/server/media/ffmpeg-threads'
import { probeVideo } from '@/server/tools/video/frames'
import { mockUpscaleClip } from '@/server/tools/video/mock'
import { openRawEncoder, readRawFrames } from '@/server/tools/video/raw-frames'

const ROOT = process.cwd()
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'media', 'sample.mp4')
const AUDIO_FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'media', 'sample.aac')

const TARGET_TRIPLES: Record<string, string> = {
  'darwin-arm64': 'aarch64-apple-darwin',
  'darwin-x64': 'x86_64-apple-darwin',
  'linux-arm64': 'aarch64-unknown-linux-gnu',
  'linux-x64': 'x86_64-unknown-linux-gnu',
  'win32-arm64': 'aarch64-pc-windows-msvc',
  'win32-x64': 'x86_64-pc-windows-msvc',
}

function targetTriple(): string {
  return TARGET_TRIPLES[`${process.platform}-${process.arch}`] ?? ''
}

function appFfmpegPath(): string {
  const suffix = process.platform === 'win32' ? '.exe' : ''
  const triple = targetTriple()

  if (triple === '') {
    return ''
  }

  return path.join(ROOT, 'src-tauri', 'binaries', `unplatform-ai-ffmpeg-${triple}${suffix}`)
}

const APP_FFMPEG = appFfmpegPath()

// The media modules read this lazily, so it must be set before the first call.
process.env.FFMPEG_PATH = APP_FFMPEG

const hasAppFfmpeg = isRunnableFile(APP_FFMPEG)

const signal = new AbortController().signal

let root = ''

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'ffmpeg-args-'))
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('ffmpeg thread arguments', () => {
  it('adds the shared engine thread cap to input and output', () => {
    expect(ffmpegThreadedArgs(['-i', 'in.mp4', '-y', 'out.mp4'])).toEqual([
      '-threads',
      '4',
      '-i',
      'in.mp4',
      '-y',
      '-threads',
      '4',
      'out.mp4',
    ])
  })

  it('keeps an empty command empty', () => {
    expect(ffmpegThreadedArgs([])).toEqual([])
  })
})

describe('ffmpeg binary resolution', () => {
  it('names the binary per platform', () => {
    expect(ffmpegBinaryName('win32')).toBe('ffmpeg.exe')
    expect(ffmpegBinaryName('darwin')).toBe('ffmpeg')
    expect(ffmpegBinaryName('linux')).toBe('ffmpeg')
  })

  it('rejects an empty sidecar before it spawns', async () => {
    const empty = path.join(root, 'empty-ffmpeg')

    await fs.writeFile(empty, '')

    expect(isRunnableFile(empty)).toBe(false)
    expect(isRunnableFile(FIXTURE)).toBe(true)
  })
})

describe.skipIf(!hasAppFfmpeg)('ffmpeg decode arguments', () => {
  it('probes the source with the app ffmpeg', async () => {
    const info = await probeVideo(FIXTURE)

    expect(info.width).toBe(320)
    expect(info.height).toBe(240)
    expect(info.fps).toBe(24)
    expect(info.hasAudio).toBe(true)
    expect(info.audioCodec).toBe('aac')
  })

  it('decodes raw rgb24 frames', async () => {
    let count = 0
    let bytes = 0

    for await (const frame of readRawFrames({
      sourcePath: FIXTURE,
      width: 320,
      height: 240,
      signal,
    })) {
      count += 1
      bytes += frame.length
    }

    expect(count).toBe(24)
    expect(bytes).toBe(24 * 320 * 240 * 3)
  })

  it('extracts a scaled frame and both boundary frames', async () => {
    const frame = path.join(root, 'frame.png')
    const first = path.join(root, 'first.png')
    const last = path.join(root, 'last.png')

    await extractFrame({ videoPath: FIXTURE, atSec: 0, width: 160, outPath: frame })
    await extractBoundaryFrame({ videoPath: FIXTURE, at: 'first', outPath: first })
    await extractBoundaryFrame({ videoPath: FIXTURE, at: 'last', outPath: last })

    for (const file of [frame, first, last]) {
      const stats = await fs.stat(file)

      expect(stats.size).toBeGreaterThan(0)
    }
  })
})

describe.skipIf(!hasAppFfmpeg)('ffmpeg encode arguments', () => {
  it('encodes raw rgb24 frames into a playable mp4', async () => {
    const outPath = path.join(root, 'raw-out.mp4')

    const encoder = openRawEncoder({
      outPath,
      sourcePath: FIXTURE,
      width: 320,
      height: 240,
      fps: 24,
      audioCodec: 'aac',
      signal,
    })

    try {
      for await (const frame of readRawFrames({
        sourcePath: FIXTURE,
        width: 320,
        height: 240,
        signal,
      })) {
        await encoder.write(frame)
      }

      await encoder.close()
    } catch (error) {
      encoder.abort()

      throw error
    }

    const info = await probeVideo(outPath)

    expect(info.width).toBe(320)
    expect(info.hasAudio).toBe(true)
  })

  it('drops the audio when the mode does not keep it', async () => {
    const outPath = path.join(root, 'raw-mute.mp4')

    const encoder = openRawEncoder({
      outPath,
      sourcePath: FIXTURE,
      width: 320,
      height: 240,
      fps: 24,
      audioCodec: 'aac',
      shouldKeepAudio: false,
      signal,
    })

    try {
      for await (const frame of readRawFrames({
        sourcePath: FIXTURE,
        width: 320,
        height: 240,
        signal,
      })) {
        await encoder.write(frame)
      }

      await encoder.close()
    } catch (error) {
      encoder.abort()

      throw error
    }

    const info = await probeVideo(outPath)

    expect(info.hasAudio).toBe(false)
  })

  it('converts a video and an audio source for the webview', async () => {
    const stamp = `${process.pid}-${Date.now()}`
    const video = await getCompatMedia({ absPath: FIXTURE, kind: 'video', ref: `video-${stamp}` })

    const audio = await getCompatMedia({
      absPath: AUDIO_FIXTURE,
      kind: 'audio',
      ref: `audio-${stamp}`,
    })

    expect((await fs.stat(video.path)).size).toBeGreaterThan(0)
    expect((await fs.stat(audio.path)).size).toBeGreaterThan(0)
  })

  it('makes a fixture video from lavfi sources', async () => {
    const outPath = path.join(root, 'lavfi.mp4')

    await makeTestVideo(outPath, { width: 64, height: 48, durationSec: 1 })

    const info = await probeVideo(outPath)

    expect(info.width).toBe(64)
    expect(info.height).toBe(48)
  })
})

describe.skipIf(!hasAppFfmpeg)('mock video upscale', () => {
  it('encodes and reuses a mock upscale clip at the target size', async () => {
    vi.stubEnv('E2E_TMPDIR', root)

    try {
      const params = { width: 320, height: 240, durationSec: 1, fps: 24, container: 'mp4' }
      const first = await mockUpscaleClip(params)
      const info = await probeVideo(first)

      expect(info.width).toBe(320)
      expect(info.height).toBe(240)
      expect(await mockUpscaleClip(params)).toBe(first)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
