import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

import { type SceneSettings, shotMoment } from '@/core/scene/scene-settings'
import type { InputSnapshot } from '@/core/schemas/generation-record'

import { imagePreset } from './helpers/image-presets'
import { documentOf, pictureOf, settingsOf } from './helpers/scene'
import { input as videoInput } from './helpers/validation-fixtures'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'scene-runs-'))

vi.stubEnv('STORAGE_ROOT', ROOT)

vi.mock('@/server/jobs/image-submit-queue', () => {
  return { startImageSubmit: async () => {} }
})

vi.mock('@/server/jobs/submit-queue', () => {
  return { startSubmit: async () => {} }
})

vi.mock('@/server/catalog/model-catalog', async () => {
  const { findPreset } = await import('@/core/presets')

  return {
    findVideoPresetAny: async (presetId: string) => {
      return findPreset(presetId)
    },
    getModelCatalog: async () => {
      return { entries: [], fetchedAt: '2026-01-01T00:00:00.000Z', toolModelPresetIds: [] }
    },
  }
})

vi.mock('@/server/secrets', () => {
  return {
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
    getSecret: () => {
      return null
    },
  }
})

vi.mock('@/server/storage/registry', () => {
  return {
    getObjectStore: () => {
      return null
    },
  }
})

const { ensureDirs } = await import('@/server/paths')
const { deleteUploadFiles, getUpload } = await import('@/server/repos/uploads')
const { getGeneration } = await import('@/server/repos/generations')
const { getImage } = await import('@/server/repos/images')
const { createGeneration } = await import('@/server/services/create-generation')
const { createImage } = await import('@/server/services/image-create')
const { priceImage } = await import('@/server/services/image-price')
const { findSceneRender, saveScene } = await import('@/server/services/scenes')

await ensureDirs()

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

/** A run as it is stored. Only sending it to a provider is left out. */
interface Run {
  id: string
  snapshot: InputSnapshot
}

async function runImage(uploadId: string): Promise<Run> {
  const preset = imagePreset('seedream-5-0-flash')

  const input = {
    presetId: preset.id,
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [uploadId],
    seed: null,
  }

  const { id } = await createImage({ preset, input, price: await priceImage({ preset, input }) })

  return { id, snapshot: (await getImage(id))?.inputsSnapshot ?? {} }
}

async function runVideo(uploadId: string): Promise<Run> {
  const { id } = await createGeneration(videoInput({ references: [uploadId] }))

  return { id, snapshot: (await getGeneration(id))?.inputsSnapshot ?? {} }
}

async function storedVideo(id: string) {
  return (await getGeneration(id))?.inputsSnapshot
}

async function storedImage(id: string) {
  return (await getImage(id))?.inputsSnapshot
}

/** Draws or finds the file and saves its card, like the editor. */
async function choose(shade: number, settings: SceneSettings) {
  const upload = (await findSceneRender(settings)) ?? (await pictureOf(shade, settings))

  return saveScene({ id: null, title: null, uploadId: upload.id, settings })
}

const EARLY: SceneSettings = {
  ...settingsOf(documentOf('studio')),
  shot: { kind: 'still', at: 0.01 },
}

const LATE: SceneSettings = { ...EARLY, shot: { kind: 'still', at: 0.02 } }

const LESS: SceneSettings = {
  ...EARLY,
  document: { ...EARLY.document, objects: EARLY.document.objects.slice(1) },
}

const RUNS = [
  { kind: 'image', run: runImage, stored: storedImage },
  { kind: 'video', run: runVideo, stored: storedVideo },
]

const PAIRS = [
  { what: 'moment', other: LATE },
  { what: 'object outside the picture', other: LESS },
]

const CASES = RUNS.flatMap((run) => {
  return PAIRS.map((pair, index) => {
    return { ...run, ...pair, shade: run.kind === 'image' ? 100 + index : 110 + index }
  })
})

/** The same change in a scene of its own, so no case finds the files of another. */
function inScene(settings: SceneSettings, distance: number): SceneSettings {
  const framing = { ...settings.document.framing, distance: distance / 10 }

  return { ...settings, document: { ...settings.document, framing } }
}

describe.each(CASES)('$kind run with one of two equal pictures: other $what', (example) => {
  const { run, stored, shade } = example
  const early = inScene(EARLY, shade)
  const other = inScene(example.other, shade)

  it('remembers, reopens and remakes the one that was chosen', async () => {
    const a = await choose(shade, early)
    const before = await run(a.upload.id)
    const b = await choose(shade, other)

    // The other one is picked again before the run starts.
    await choose(shade, early)

    const chosen = await run(b.upload.id)
    const ref = chosen.snapshot[b.upload.id]?.scene

    expect(b.upload.sha256).toBe(a.upload.sha256)
    expect(ref?.settings).toEqual(other)
    expect(ref?.sceneId).toBe(b.scene.id)
    expect(shotMoment((ref?.settings ?? early).shot)).toBe(shotMoment(other.shot))

    // Its file is deleted. The twin must not stand in, because it would reopen wrong.
    await deleteUploadFiles({ id: b.upload.id, ext: b.upload.ext })
    expect(await findSceneRender(other)).toBeNull()

    const again = await choose(shade, other)

    expect(again.upload.id).not.toBe(a.upload.id)
    expect((await getUpload(again.upload.id))?.scene?.settings).toEqual(other)

    // Nothing of this touched the first run.
    expect(before.snapshot[a.upload.id]?.scene?.settings).toEqual(early)
    expect(await stored(before.id)).toEqual(before.snapshot)
  })
})
