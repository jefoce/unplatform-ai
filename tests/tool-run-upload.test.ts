import type * as NodeChildProcess from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { ToolRole } from '@/core/tools/tool-types'
import type * as RegistryModule from '@/server/jobs/tool-registry'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as MasksModule from '@/server/masks/files'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as UploadsModule from '@/server/repos/uploads'

const SPAWNS: string[] = []

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeChildProcess>()
  const nodeSpawn = actual.spawn
  const nodeExecFile = actual.execFile

  return {
    ...actual,
    spawn: (...args: Parameters<typeof nodeSpawn>) => {
      SPAWNS.push('spawn')

      return nodeSpawn(...args)
    },
    execFile: (...args: Parameters<typeof nodeExecFile>) => {
      SPAWNS.push('execFile')

      return nodeExecFile(...args)
    },
  }
})

const ROOT = path.join(os.tmpdir(), `tool-run-upload-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

const MOCKS = [
  'UPSCALE_MOCK',
  'MATTING_MOCK',
  'CLEAN_UP_MOCK',
  'RESTORE_MOCK',
  'BLUR_MOCK',
  'SMOOTH_MOTION_MOCK',
  'VIDEO_TOOL_MOCK',
] as const

const PREVIOUS_ENV = snapshotEnv()

process.env.STORAGE_ROOT = ROOT

for (const name of MOCKS) {
  process.env[name] = '1'
}

let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let images: typeof ImagesModule
let generations: typeof GenerationsModule
let uploads: typeof UploadsModule
let runLocalTool: typeof RunLocalModule.runLocalTool
let registry: typeof RegistryModule
let writeMaskPng: typeof MasksModule.writeMaskPng

interface UploadedFixture {
  upload: UploadItem
  bytes: Buffer
}

interface RoleCase {
  role: ToolRole
  inputs: ToolRecord['inputs']
}

const IMAGE_ROLES: RoleCase[] = [
  { role: 'upscale', inputs: { scale: 2 } },
  { role: 'remove_background', inputs: { edge: 'soft' } },
  { role: 'clean_up', inputs: { engine: 'fast', maskId: '' } },
  { role: 'restore', inputs: { kind: 'faces' } },
  { role: 'blur_background', inputs: { strength: 50 } },
  { role: 'mask_apply', inputs: { maskIds: [], invert: false, grow: 0, feather: 0 } },
]

const VIDEO_ROLES: RoleCase[] = [
  { role: 'upscale_video', inputs: { scale: 2 } },
  { role: 'remove_background_video', inputs: { edge: 'soft' } },
  { role: 'smooth_motion', inputs: { mode: '2x' } },
]

const MISSING_ROLES: RoleCase[] = [
  { role: 'upscale', inputs: { scale: 2 } },
  { role: 'upscale_video', inputs: { scale: 2 } },
  { role: 'smooth_motion', inputs: { mode: '2x' } },
]

function snapshotEnv(): Record<string, string | undefined> {
  return Object.fromEntries(
    MOCKS.map((name) => {
      return [name, process.env[name]]
    }),
  )
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  images = await import('@/server/repos/images')
  generations = await import('@/server/repos/generations')
  uploads = await import('@/server/repos/uploads')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  registry = await import('@/server/jobs/tool-registry')
  writeMaskPng = (await import('@/server/masks/files')).writeMaskPng
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  for (const name of MOCKS) {
    process.env[name] = PREVIOUS_ENV[name]
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

async function solidPng(size: number): Promise<Buffer> {
  return sharp({ create: { width: size, height: size, channels: 4, background: '#4488cc' } })
    .png()
    .toBuffer()
}

async function imageUpload(size = 64): Promise<UploadedFixture> {
  const bytes = await solidPng(size)

  const upload = await uploads.saveFileUpload({
    bytes,
    originalName: 'upload.png',
    sha256: randomUUID().replaceAll('-', '').padEnd(64, 'a'),
    width: size,
    height: size,
  })

  return { upload, bytes }
}

async function videoUpload(): Promise<UploadedFixture> {
  const bytes = await fs.readFile(path.join(process.cwd(), 'tests/fixtures/media/sample.mp4'))

  const upload = await uploads.saveFileUpload({
    bytes,
    originalName: 'upload.mp4',
    sha256: randomUUID().replaceAll('-', '').padEnd(64, 'a'),
    durationSec: 1,
  })

  return { upload, bytes }
}

async function maskRef(): Promise<string> {
  const recordId = randomUUID()
  const name = `${randomUUID()}.png`
  const dir = path.join(ROOT, 'edits', recordId)

  const mask = await sharp({
    create: { width: 64, height: 64, channels: 4, background: '#ffffff' },
  })
    .png()
    .toBuffer()

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, name), mask)

  return `edits/${recordId}/${name}`
}

async function inputsFor(item: RoleCase): Promise<ToolRecord['inputs']> {
  if (item.role === 'clean_up') {
    const mask = await solidPng(64)
    const maskId = await writeMaskPng(`data:image/png;base64,${mask.toString('base64')}`)

    return { engine: 'fast', maskId }
  }

  if (item.role === 'mask_apply') {
    return { maskIds: [await maskRef()], invert: false, grow: 0, feather: 0 }
  }

  return item.inputs
}

async function uploadTool(item: RoleCase, uploadId: string): Promise<ToolRecord> {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: item.role,
    engine: 'builtin',
    source: { uploadId },
    destination: 'new-item',
    inputs: await inputsFor(item),
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

async function expectUploadCopy(params: {
  savedAs: string
  upload: UploadedFixture
  kind: 'image' | 'video'
}): Promise<void> {
  const { savedAs, upload, kind } = params
  const stack = await stacks.readEditStack(savedAs)

  if (isNil(stack)) {
    throw new Error('Expected a new item stack')
  }

  const [v1, v2] = stack.versions

  if (isNil(v1) || isNil(v2)) {
    throw new Error('Expected two versions')
  }

  expect(stack.versions).toHaveLength(2)
  expect(v1.label).toBe('Original')
  expect(v2.parentId).toBe(v1.id)
  expect(stack.coverId).toBe(v2.id)

  const copied = await fs.readFile(path.join(ROOT, v1.file))

  const original = await fs.readFile(
    path.join(ROOT, 'uploads', `${upload.upload.id}${upload.upload.ext}`),
  )

  expect(copied).toEqual(original)

  if (kind === 'image') {
    expect(await images.getImage(savedAs)).not.toBeNull()
  } else {
    expect(await generations.getGeneration(savedAs)).not.toBeNull()
  }
}

describe('upload sources become new items', () => {
  it.each(IMAGE_ROLES)('$role copies the upload and the result', async (item) => {
    const fixture = await imageUpload()
    const record = await uploadTool(item, fixture.upload.id)

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')

    if (isNil(saved?.savedAs)) {
      throw new Error('Expected a saved new item')
    }

    await expectUploadCopy({ savedAs: saved.savedAs, upload: fixture, kind: 'image' })
  })

  it.each(VIDEO_ROLES)('$role copies the upload and the result', async (item) => {
    const fixture = await videoUpload()
    const record = await uploadTool(item, fixture.upload.id)

    await tools.saveTool(record)
    await runLocalTool(record.id, new AbortController().signal)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')

    if (isNil(saved?.savedAs)) {
      throw new Error('Expected a saved new item')
    }

    await expectUploadCopy({ savedAs: saved.savedAs, upload: fixture, kind: 'video' })
  })
})

describe('missing uploads', () => {
  it.each(MISSING_ROLES)('$role fails before compute', async (item) => {
    const record = await uploadTool(item, randomUUID())
    const runner = registry.LOCAL_TOOL_RUNNERS[item.role]

    await tools.saveTool(record)

    const spawnsBefore = SPAWNS.length

    await expect(runner({ id: record.id, signal: new AbortController().signal })).rejects.toThrow(
      /upload not found/u,
    )

    expect(SPAWNS).toHaveLength(spawnsBefore)
  })

  it('rejects an upload id outside the root', async () => {
    const record = await uploadTool({ role: 'upscale', inputs: { scale: 2 } }, '../../etc/passwd')

    await tools.saveTool(record)

    await expect(
      registry.LOCAL_TOOL_RUNNERS.upscale({
        id: record.id,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/upload not found/u)
  })
})
