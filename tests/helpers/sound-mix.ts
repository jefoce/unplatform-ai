import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { LinkMode, UploadItem } from '@/core/schemas/upload-item'
import type { SoundMixResult, SoundTarget } from '@/core/sound-mix/api'
import type { SoundMix } from '@/core/sound-mix/mix'
import type * as uploadRecord from '@/server/repos/upload-record'

import { storedRecord } from './stored-record'

export const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-sound-mix-'))

process.env.STORAGE_ROOT = root

interface MixMocks {
  runs: number

  /** Runs while the model splits. */
  during: (() => Promise<void>) | null
  linkFails: boolean
  recordFails: boolean
  linkMode: 'symlink' | 'hardlink' | 'copy'
}

const mocks = vi.hoisted(() => {
  const state: MixMocks = {
    runs: 0,
    during: null,
    linkFails: false,
    recordFails: false,
    linkMode: 'symlink',
  }

  return state
})

/** Gives each of the three parts a third of the sound, planar like the model. */
vi.mock('@/server/tools/split-sound/engine', () => {
  return {
    withSplitter: async (_: unknown, run: (split: unknown) => Promise<unknown>) => {
      mocks.runs += 1
      await mocks.during?.()

      return run((mix: Float32Array) => {
        const parts = new Float32Array(mix.length * 3)

        for (const [at, value] of mix.entries()) {
          for (const part of [0, 1, 2]) {
            parts[part * mix.length + at] = value / 3
          }
        }

        return Promise.resolve(parts)
      })
    },
  }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

interface LinkPaths {
  target: string
  media: string
}

/** Windows often has no symlinks, and another drive no hard links either. */
async function linkAs(mode: MixMocks['linkMode'], { target, media }: LinkPaths): Promise<LinkMode> {
  if (mode === 'symlink') {
    await fs.symlink(target, media)
  } else if (mode === 'hardlink') {
    await fs.link(target, media)
  } else {
    await fs.copyFile(target, media)
  }

  return mode
}

vi.mock('@/server/uploads/upload-link', () => {
  return {
    linkOrCopy: (target: string, media: string) => {
      if (mocks.linkFails) {
        return Promise.reject(new Error('no link'))
      }

      return linkAs(mocks.linkMode, { target, media })
    },
  }
})

/** Fails the last step of a relink, after the file was replaced. */
vi.mock('@/server/repos/upload-record', async (original) => {
  const real = await original<typeof uploadRecord>()

  return {
    ...real,
    updateUpload: (id: string, patch: (item: UploadItem) => UploadItem) => {
      return real.updateUpload(id, (item) => {
        const next = patch(item)

        if (mocks.recordFails && next.isRelinking !== true) {
          throw new Error('disk full')
        }

        return next
      })
    },
  }
})

const { UPLOADS_DIR, VIDEOS_DIR } = await import('@/server/paths')

export const { uploadPaths } = await import('@/server/paths')
const { runFfmpeg, captureStderr } = await import('@/server/media/ffmpeg')
const { hashFile } = await import('@/server/storage/hash')
const { saveGeneration } = await import('@/server/repos/generations')

export const { loadGeneration } = await import('@/server/repos/generations')

export const { readEditStack } = await import('@/server/repos/edit-stacks')
export const { getUpload } = await import('@/server/repos/uploads')
const { resolveMediaRef } = await import('@/server/fs/media-ref')

export const { sweepInterruptedTemps } = await import('@/server/fs/temp-sweep')

export const { createGenerationLinkUpload } = await import('@/server/uploads/uploads')

export const { soundMixState } = await import('@/server/sound-mix/sound-mix')
export const { recordMixTarget } = await import('@/server/sound-mix/record-target')
export const { repairLinkedUploads } = await import('@/server/sound-mix/linked-uploads')
export const { appendEditVersion } = await import('@/server/edits/append-version')
const { POST } = await import('@/app/api/sound-mix/route')
const { saveSoundMix } = await import('@/lib/api/sound-mix')

export const video = path.join(root, 'sample.mp4')
export const QUIET: SoundMix = [1, 0, 0]

beforeAll(async () => {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const headers = { ...init.headers, host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }

    return POST(new Request(new URL(url, 'http://127.0.0.1:3000'), { ...init, headers }))
  })

  await fs.mkdir(VIDEOS_DIR, { recursive: true })
  await fs.mkdir(UPLOADS_DIR, { recursive: true })

  await runFfmpeg({
    args: [
      ...['-f', 'lavfi', '-i', 'testsrc=s=160x90:r=10:d=1'],
      ...['-f', 'lavfi', '-i', 'sine=f=440:d=1', '-ac', '1'],
      ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-y', video],
    ],
    timeoutMs: 20_000,
  })
})

afterEach(() => {
  mocks.during = null
  mocks.linkFails = false
  mocks.recordFails = false
  mocks.linkMode = 'symlink'
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await fs.rm(root, { recursive: true, force: true })
})

/** The page's own call against the real route, so the answer between them is tested too. */
export function save(target: SoundTarget, mix: SoundMix): Promise<SoundMixResult> {
  const { signal } = new AbortController()

  return saveSoundMix({ target, mix, signal, onProgress: vi.fn() })
}

export async function sha(file: string): Promise<string> {
  return (await hashFile(file)).sha256Hex
}

export async function pathOf(ref: string): Promise<string> {
  return (await resolveMediaRef(ref.split('/'))).absolutePath
}

export async function loudness(file: string): Promise<number> {
  const text = await captureStderr(['-i', file, '-af', 'volumedetect', '-f', 'null', '-'])

  return Number(/mean_volume: (-?[\d.]+)/.exec(text)?.[1])
}

/** The picture alone, byte for byte as it is stored. */
export async function pictureSha(file: string): Promise<string> {
  const out = path.join(root, `${randomUUID()}.h264`)

  await runFfmpeg({
    args: ['-i', file, '-map', '0:v', '-c', 'copy', '-f', 'h264', '-y', out],
    timeoutMs: 20_000,
  })

  return sha(out)
}

interface TestRecord {
  recordId: string
  original: string
  target: SoundTarget
}

export async function newRecord(): Promise<TestRecord> {
  const recordId = randomUUID()
  const original = path.join(VIDEOS_DIR, `${recordId}.mp4`)

  await fs.copyFile(video, original)
  await saveGeneration({ ...storedRecord(recordId), output: { video: `${recordId}.mp4` } })

  return { recordId, original, target: { recordId, versionId: null } }
}

export async function onlyVersion(recordId: string): Promise<EditVersion> {
  const stack: EditStack | null = await readEditStack(recordId)
  const [version, ...others] = stack?.versions ?? []

  if (version === undefined || others.length > 0) {
    throw new Error('expected exactly one version')
  }

  return version
}

/** Every split is forgotten, so the next save has to work and can be disturbed. */
export async function forgetSplits(): Promise<void> {
  await fs.rm(path.join(root, 'editor', 'splits'), { recursive: true, force: true })
}

export function toolVersion(file: string): EditVersion {
  return {
    id: randomUUID(),
    parentId: null,
    toolId: randomUUID(),
    file,
    width: 160,
    height: 90,
    hasAlpha: false,
    label: 'Upscale 2x',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

export { mocks }
