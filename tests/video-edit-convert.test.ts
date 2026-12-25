import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { UploadItem } from '../src/core/schemas/upload-item'

const ROOT = path.join(os.tmpdir(), `cf-video-edit-convert-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const { makeTestVideo } = await import('@/server/media/ffmpeg')
const { convertEditClip } = await import('@/server/media/edit-clip')
const { probeVideo } = await import('@/server/tools/video/frames')
const { getPreset } = await import('@/core/presets')

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'uploads'), { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

async function convert(presetId: string, item: UploadItem) {
  const { edit } = getPreset(presetId)

  if (edit === undefined) {
    throw new Error('No edit block')
  }

  return convertEditClip({ upload: item, edit })
}

describe('converting a clip', () => {
  interface ClipParams {
    width: number
    height: number
  }

  async function upload(size: ClipParams): Promise<UploadItem> {
    const id = randomUUID()
    const file = path.join(ROOT, 'uploads', `${id}.mp4`)

    await makeTestVideo(file, { ...size, durationSec: 1 })

    return {
      id,
      source: 'file',
      kind: 'video',
      mime: 'video/mp4',
      ext: '.mp4',
      originalName: 'clip.mp4',
      sizeBytes: (await fs.stat(file)).size,
      createdAt: new Date().toISOString(),
      ...size,
    }
  }

  it('sends a clip that already fits as it is', async () => {
    expect(await convert('muse-video-2', await upload({ width: 1280, height: 720 }))).toBeNull()
    expect(await convert('aleph-2', await upload({ width: 640, height: 360 }))).toBeNull()
    expect(await convert('happywan', await upload({ width: 1920, height: 1080 }))).toBeNull()
  })

  it('scales to a size the model takes and keeps the sound', async () => {
    const copy = await convert('muse-video-2', await upload({ width: 1920, height: 1080 }))
    const info = await probeVideo(copy?.file ?? '')

    expect(info).toMatchObject({ width: 1280, height: 720, fps: 24, hasAudio: true })
    expect(info.durationSec).toBeCloseTo(1, 1)
  })

  it('changes the frame rate', async () => {
    const item = await upload({ width: 1280, height: 720 })
    const edit = getPreset('muse-video-2').edit

    if (edit?.format === undefined || edit.format === null) {
      throw new Error('No format')
    }

    const copy = await convertEditClip({
      upload: item,
      edit: { ...edit, format: { ...edit.format, fps: 12 } },
    })

    expect((await probeVideo(copy?.file ?? '')).fps).toBe(12)
  })

  it('refuses a shape instead of cropping it', async () => {
    await expect(
      convert('muse-video-2', await upload({ width: 900, height: 720 })),
    ).rejects.toThrow('This model edits 16:9, 9:16, 1:1, 4:3, 3:4, or 21:9 clips')
  })
})
