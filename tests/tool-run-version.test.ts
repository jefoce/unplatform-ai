import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as MasksModule from '@/server/masks/files'
import type * as PathsModule from '@/server/paths'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as GenerationsModule from '@/server/repos/generations'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'
import { record } from './helpers/history-records'

const ROOT = path.join(os.tmpdir(), `tool-run-version-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

const MOCK_ENV = [
  'UPSCALE_MOCK',
  'MATTING_MOCK',
  'CLEAN_UP_MOCK',
  'RESTORE_MOCK',
  'BLUR_MOCK',
  'SMOOTH_MOTION_MOCK',
  'VIDEO_TOOL_MOCK',
] as const

const PREVIOUS_MOCKS = MOCK_ENV.map((name) => {
  return process.env[name]
})

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let runLocalTool: typeof RunLocalModule.runLocalTool
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let generations: typeof GenerationsModule
let paths: typeof PathsModule
let writeMaskPng: typeof MasksModule.writeMaskPng

let maskDataUrl: string
let maskPng: Buffer
let videoInfo: { width: number; height: number; durationSec: number }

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

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  for (const name of MOCK_ENV) {
    process.env[name] = '1'
  }

  fixtures = await import('./helpers/edit-version-fixtures')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  generations = await import('@/server/repos/generations')
  paths = await import('@/server/paths')
  writeMaskPng = (await import('@/server/masks/files')).writeMaskPng

  const mask = await sharp({
    create: {
      width: 96,
      height: 96,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer()

  maskPng = mask
  maskDataUrl = `data:image/png;base64,${mask.toString('base64')}`

  const { probeVideo } = await import('@/server/tools/video/frames')
  const fixture = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

  videoInfo = await probeVideo(fixture)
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

async function inputsFor(
  item: RoleCase,
  recordId: string,
  maskName: string,
): Promise<ToolRecord['inputs']> {
  if (item.role === 'clean_up') {
    return { engine: 'fast', maskId: await writeMaskPng(maskDataUrl) }
  }

  if (item.role === 'mask_apply') {
    return {
      ...item.inputs,
      maskIds: [`edits/${recordId}/${maskName}`],
    }
  }

  return item.inputs
}

function toolRecord(params: {
  role: ToolRole
  recordId: string
  inputs: ToolRecord['inputs']
  fromVersionId?: string
  upload?: string
}): ToolRecord {
  const now = new Date().toISOString()
  const { role, recordId, inputs, fromVersionId, upload } = params

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source:
      upload === undefined
        ? { recordKind: isVideoToolRole(role) ? 'video' : 'image', recordId }
        : { uploadId: upload },
    fromVersionId,
    inputs,
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

async function seedRoot(params: {
  recordId: string
  width: number
  height: number
}): Promise<EditVersion> {
  const { recordId, width, height } = params

  const version: EditVersion = {
    id: randomUUID(),
    parentId: null,
    toolId: 'original',
    file: `images/${recordId}-0.png`,
    width,
    height,
    hasAlpha: false,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  const stack: EditStack = { recordId, coverId: version.id, versions: [version] }

  await stacks.saveEditStack(stack)

  return version
}

async function runImageTool(params: RoleCase & { isVersioned: boolean }): Promise<{
  stack: EditStack | null
  tool: ToolRecord
}> {
  const { role, isVersioned } = params
  const card = await fixtures.createCard({ root: ROOT, width: 96, height: 96 })
  const maskName = `${randomUUID()}.png`
  const inputs = await inputsFor(params, card.recordId, maskName)

  if (role === 'mask_apply') {
    const dir = path.join(ROOT, 'edits', card.recordId)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, maskName), maskPng)
  }

  const fromVersionId = isVersioned
    ? (await seedRoot({ ...card, width: 96, height: 96 })).id
    : undefined

  const tool = toolRecord({ role, recordId: card.recordId, inputs, fromVersionId })

  await tools.saveTool(tool)
  await runLocalTool(tool.id, new AbortController().signal)

  const after = await tools.loadTool(tool.id)

  if (after?.status === 'failed') {
    throw new Error(`run failed: ${JSON.stringify(after.error)}`)
  }

  return { stack: await stacks.readEditStack(card.recordId), tool }
}

async function runVideoTool(
  params: RoleCase,
): Promise<{ stack: EditStack | null; tool: ToolRecord }> {
  const { role, inputs } = params
  const recordId = randomUUID()
  const target = paths.downloadPaths(recordId).video
  const fixture = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')
  const stats = await fs.stat(fixture)

  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.copyFile(fixture, target)

  const base = record({ id: recordId, createdAt: new Date().toISOString() })

  await generations.saveGeneration({
    ...base,
    output: {
      video: path.basename(target),
      width: videoInfo.width,
      height: videoInfo.height,
      durationSec: videoInfo.durationSec,
      bytes: stats.size,
      hasAlpha: false,
    },
  })

  const tool = toolRecord({ role, recordId, inputs })

  await tools.saveTool(tool)
  await runLocalTool(tool.id, new AbortController().signal)

  const after = await tools.loadTool(tool.id)

  if (after?.status === 'failed') {
    throw new Error(`video run failed: ${JSON.stringify(after.error)}`)
  }

  return { stack: await stacks.readEditStack(recordId), tool }
}

function expectResultVersion(params: { stack: EditStack | null; tool: ToolRecord }): void {
  const { stack, tool } = params

  if (stack === null) {
    throw new Error('Tool created no stack')
  }

  const [v1, v2] = stack.versions

  expect(stack.versions).toHaveLength(2)
  expect(v1?.toolId).toBe('original')
  expect(v2?.toolId).toBe(tool.id)
  expect(v2?.parentId).toBe(v1?.id)
  expect(stack.coverId).toBe(v2?.id)
}

describe('tool runs store one input and one result version', () => {
  it.each(IMAGE_ROLES)('stores a $role run on the record', async (item) => {
    const result = await runImageTool({ ...item, isVersioned: false })

    expectResultVersion(result)
  })

  it.each(IMAGE_ROLES)('stores a $role run on an explicit version', async (item) => {
    const result = await runImageTool({ ...item, isVersioned: true })

    expectResultVersion(result)
  })

  it.each(VIDEO_ROLES)('stores a $role run on the record', async (item) => {
    const result = await runVideoTool(item)

    expectResultVersion(result)
  })
})
