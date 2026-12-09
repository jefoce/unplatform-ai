import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { GenerationRecordSchema } from '../src/core/schemas/generation-record'

const ROOT = path.join(os.tmpdir(), `upai-upgrade-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

interface Fixture {
  generation: string
  image: string
  upload: string
}

const ids: Fixture = {
  generation: randomUUID(),
  image: randomUUID(),
  upload: randomUUID(),
}

// 0.5.2 shapes from `git show 0.5.2:src/core/schemas/*.ts`. The 0.6.0 schema
// adds optional fields, so these records must still parse.
const generationRecord = {
  id: ids.generation,
  createdAt: '2026-11-18T10:00:00.000Z',
  updatedAt: '2026-11-18T10:01:00.000Z',
  status: 'completed',
  input: {
    presetId: 'wan22-t2v',
    tab: 'frames',
    prompt: 'old video',
    audio: false,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    frames: { start: null, end: null },
    references: [],
    seed: null,
  },
  preset: { id: 'wan22-t2v', title: 'Wan 2.2', slug: 'wan-2-2' },
  inputsSnapshot: {},
  seedUsed: null,
  favorite: false,
  cost: {
    currency: 'USD',
    pricePerSec: 0,
    priceSource: 'unknown',
    estimatedUsd: 0,
    actualUsd: null,
    isByok: null,
    billed: null,
  },
  output: { video: `downloads/${ids.generation}.mp4` },
}

const imageRecord = {
  id: ids.image,
  createdAt: '2026-11-18T10:00:00.000Z',
  updatedAt: '2026-11-18T10:01:00.000Z',
  status: 'completed',
  preset: { id: 'sdxl-image', title: 'SDXL', slug: 'sdxl-image' },
  input: {
    presetId: 'sdxl-image',
    prompt: 'old image',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
  },
  outputs: [
    {
      id: randomUUID(),
      index: 0,
      status: 'saved',
      file: `images/${ids.image}.png`,
      mediaType: 'image/png',
      width: 8,
      height: 8,
      bytes: 10,
      favorite: false,
    },
  ],
  seedUsed: null,
  cost: {
    currency: 'USD',
    unit: 'image',
    estimatedUsd: 0,
    actualUsd: null,
    priceSource: 'unknown',
    billed: null,
  },
}

const uploadRecord = {
  id: ids.upload,
  source: 'file',
  kind: 'image',
  mime: 'image/png',
  ext: '.png',
  originalName: 'old.png',
  sizeBytes: 10,
  createdAt: '2026-11-18T10:00:00.000Z',
}

const settings = { engineDevice: { device: 'cpu' } }

// desktop.json from 0.5.2 settings.rs. The 0.6.0 shell reads the same fields.
const desktopSettings = {
  port: 51234,
  width: 1600,
  height: 1000,
  x: 20,
  y: 30,
  autoCheckUpdates: false,
}

const secret = { OPENROUTER_API_KEY: 'sk-upgrade-test' }

interface Paths {
  VIDEOS_DIR: string
  LEGACY_DOWNLOADS_DIR: string
  IMAGES_DIR: string
  UPLOADS_DIR: string
  DATA_DIR: string
}

let paths: Paths
let migrateDownloadsDir: () => Promise<{ status: string }>
let listGenerations: () => Promise<Array<Record<string, unknown>>>
let listImages: () => Promise<Array<Record<string, unknown>>>
let getUpload: (id: string) => Promise<Record<string, unknown> | null>
let readEngineDevice: () => { device: string }
let fileBackend: () => { get: (name: 'OPENROUTER_API_KEY') => Promise<string | null> }

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true })

  await fs.writeFile(file, JSON.stringify(value, null, 2))
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

async function readBytes(file: string): Promise<Buffer> {
  return fs.readFile(file)
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  paths = await import('@/server/paths')
  migrateDownloadsDir = (await import('@/server/fs/migrate-downloads')).migrateDownloadsDir
  listGenerations = (await import('@/server/repos/generations')).listGenerations
  listImages = (await import('@/server/repos/images')).listImages
  getUpload = (await import('@/server/repos/uploads')).getUpload
  readEngineDevice = (await import('@/server/settings/store')).readEngineDevice
  fileBackend = (await import('@/server/secrets/file')).fileBackend

  await writeJson(path.join(paths.LEGACY_DOWNLOADS_DIR, `${ids.generation}.json`), generationRecord)
  await writeJson(path.join(paths.IMAGES_DIR, `${ids.image}.json`), imageRecord)
  await writeJson(path.join(paths.UPLOADS_DIR, `${ids.upload}.json`), uploadRecord)
  await writeJson(path.join(paths.DATA_DIR, 'settings.json'), settings)
  await writeJson(path.join(ROOT, 'desktop.json'), desktopSettings)
  await fs.writeFile(path.join(ROOT, 'secrets.json'), JSON.stringify(secret), { mode: 0o600 })
  await fs.chmod(path.join(ROOT, 'secrets.json'), 0o600)

  await migrateDownloadsDir()
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('upgrade from 0.5.2 storage', () => {
  it('moves the downloads folder to videos once', async () => {
    expect(await exists(paths.LEGACY_DOWNLOADS_DIR)).toBe(false)
    expect(await exists(path.join(paths.VIDEOS_DIR, `${ids.generation}.json`))).toBe(true)
    expect(await exists(path.join(paths.DATA_DIR, 'downloads-moved.json'))).toBe(true)
  })

  it('loads every old record with the 0.6.0 defaults', async () => {
    const generations = await listGenerations()

    const record = generations.find((entry) => {
      return entry.id === ids.generation
    })

    expect(record?.provider).toBe('openrouter')
    expect(record?.origin).toBeUndefined()
    expect(record?.edits).toBeUndefined()
    expect(record?.tool).toBeUndefined()

    const images = await listImages()

    const image = images.find((entry) => {
      return entry.id === ids.image
    })

    expect(image?.provider).toBe('openrouter')
    expect(image?.origin).toBeUndefined()

    const upload = await getUpload(ids.upload)

    expect(upload?.originalName).toBe('old.png')
    expect(upload?.sourceRecordId).toBeUndefined()
  })

  it('parses a 0.5.2 record with the current schema', () => {
    const parsed = GenerationRecordSchema.parse(generationRecord)

    expect(parsed.provider).toBe('openrouter')
    expect(parsed.origin).toBeUndefined()
  })

  it('carries the settings and secrets over unchanged', async () => {
    expect(readEngineDevice()).toEqual({ device: 'cpu' })
    await expect(fileBackend().get('OPENROUTER_API_KEY')).resolves.toBe('sk-upgrade-test')

    const desktop = await readBytes(path.join(ROOT, 'desktop.json'))
    const settingsBytes = await readBytes(path.join(paths.DATA_DIR, 'settings.json'))
    const secrets = await readBytes(path.join(ROOT, 'secrets.json'))

    expect(JSON.parse(desktop.toString('utf8'))).toEqual(desktopSettings)
    expect(JSON.parse(settingsBytes.toString('utf8'))).toEqual(settings)
    expect(JSON.parse(secrets.toString('utf8'))).toEqual(secret)
  })

  it('leaves the image and upload files untouched', async () => {
    const image = await readBytes(path.join(paths.IMAGES_DIR, `${ids.image}.json`))
    const upload = await readBytes(path.join(paths.UPLOADS_DIR, `${ids.upload}.json`))

    expect(JSON.parse(image.toString('utf8'))).toEqual(imageRecord)
    expect(JSON.parse(upload.toString('utf8'))).toEqual(uploadRecord)
  })
})

describe('legacy storage keys', () => {
  it('moves the old glass level to the shared key', async () => {
    const store = new Map<string, string>([['glass-level', 'light']])

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => {
          return store.get(key) ?? null
        },
        setItem: (key: string, value: string) => {
          store.set(key, value)
        },
        removeItem: (key: string) => {
          store.delete(key)
        },
      },
    })

    const { moveLocal } = await import('@/lib/local-store')
    const { LEGACY_STORAGE_KEYS, STORAGE_KEYS } = await import('@/lib/storage-keys')

    moveLocal(LEGACY_STORAGE_KEYS.glassLevel, STORAGE_KEYS.glassLevel)

    expect(store.get(STORAGE_KEYS.glassLevel)).toBe('light')
    expect(store.has(LEGACY_STORAGE_KEYS.glassLevel)).toBe(false)

    vi.unstubAllGlobals()
  })
})
