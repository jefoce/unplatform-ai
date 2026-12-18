import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import type { ImageRecord } from '../src/core/schemas/image-record'
import { storedRecord } from './helpers/stored-record'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-append-version-'))

process.env.STORAGE_ROOT = root

const append = await import('../src/server/edits/append-version')
const edits = await import('../src/server/repos/edit-stacks')
const generations = await import('../src/server/repos/generations')
const images = await import('../src/server/repos/images')
const paths = await import('../src/server/paths')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

interface VersionParams {
  id: string
  parentId: string | null
  label: string
}

function version(params: VersionParams): EditVersion {
  const { id, parentId, label } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/${randomUUID()}/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function copiedVersion(params: { recordId: string; id: string; label: string }): EditVersion {
  const { recordId, id, label } = params

  return {
    ...version({ id, parentId: null, label }),
    file: `edits/${recordId}/${id}.png`,
  }
}

function imageRecord(id: string): ImageRecord {
  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: null,
    },
  }
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.stat(target)

    return true
  } catch {
    return false
  }
}

async function writeCopiedVersion(params: {
  recordId: string
  version: EditVersion
}): Promise<string> {
  const { recordId, version } = params
  const dir = path.join(paths.EDITS_DIR, recordId)
  const file = path.join(dir, path.basename(version.file))

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, 'png')

  return dir
}

async function stackWithRoot(): Promise<EditStack> {
  const recordId = randomUUID()
  const rootVersion = version({ id: randomUUID(), parentId: null, label: 'Original' })

  const stack: EditStack = {
    recordId,
    coverId: rootVersion.id,
    versions: [rootVersion],
  }

  await edits.saveEditStack(stack)

  return stack
}

describe('append edit version', () => {
  it('keeps both versions when two appends run at once', async () => {
    const stack = await stackWithRoot()
    const first = version({ id: randomUUID(), parentId: null, label: 'Upscale 2x' })
    const second = version({ id: randomUUID(), parentId: null, label: 'Upscale 4x' })

    await Promise.all([
      append.appendEditVersion({ recordId: stack.recordId, root: null, version: first }),
      append.appendEditVersion({ recordId: stack.recordId, root: null, version: second }),
    ])

    const stored = await edits.readEditStack(stack.recordId)

    if (isNil(stored)) {
      throw new Error('stack missing after appends')
    }

    const ids = stored.versions.map((entry) => {
      return entry.id
    })

    expect(stored.versions).toHaveLength(3)
    expect(ids).toContain(first.id)
    expect(ids).toContain(second.id)
    expect([first.id, second.id]).toContain(stored.coverId)
  })

  it('parents on the viewed version while the cover is newer', async () => {
    const stack = await stackWithRoot()
    const rootVersion = stack.versions[0]

    if (isNil(rootVersion)) {
      throw new Error('root version missing')
    }

    const viewed = version({ id: randomUUID(), parentId: rootVersion.id, label: 'V2' })
    const cover = version({ id: randomUUID(), parentId: rootVersion.id, label: 'V3' })

    await edits.saveEditStack({
      recordId: stack.recordId,
      coverId: cover.id,
      versions: [rootVersion, viewed, cover],
    })

    await append.appendEditVersion({
      recordId: stack.recordId,
      root: null,
      parentId: viewed.id,
      version: version({ id: randomUUID(), parentId: null, label: 'Upscale 4x' }),
    })

    const stored = await edits.readEditStack(stack.recordId)

    expect(stored?.versions[3]?.parentId).toBe(viewed.id)
  })

  it('parents on the cover when the given version is unknown', async () => {
    const stack = await stackWithRoot()

    await append.appendEditVersion({
      recordId: stack.recordId,
      root: null,
      parentId: randomUUID(),
      version: version({ id: randomUUID(), parentId: null, label: 'Mask edit' }),
    })

    const stored = await edits.readEditStack(stack.recordId)

    expect(stored?.versions[1]?.parentId).toBe(stack.coverId)
  })

  it('seeds the stack with the root version when it is missing', async () => {
    const recordId = randomUUID()
    const rootVersion = version({ id: randomUUID(), parentId: null, label: 'Original' })
    const next = version({ id: randomUUID(), parentId: null, label: 'Upscale 4x' })

    await generations.saveGeneration(storedRecord(recordId))

    await append.appendEditVersion({ recordId, root: rootVersion, version: next })

    const stored = await edits.readEditStack(recordId)

    const ids = stored?.versions.map((entry) => {
      return entry.id
    })

    expect(ids).toEqual([rootVersion.id, next.id])
    expect(stored?.coverId).toBe(next.id)
    expect(stored?.versions[1]?.parentId).toBe(rootVersion.id)
  })

  it('seeds the stack of a freshly saved image record', async () => {
    const recordId = randomUUID()
    const rootVersion = version({ id: randomUUID(), parentId: null, label: 'Original' })
    const next = version({ id: randomUUID(), parentId: null, label: 'Upscale 2x' })

    await images.saveImage(imageRecord(recordId))

    await append.appendEditVersion({ recordId, root: rootVersion, version: next })

    const stored = await edits.readEditStack(recordId)

    expect(stored?.versions).toHaveLength(2)
    expect(stored?.versions[1]?.parentId).toBe(rootVersion.id)
  })
})

describe('append edit version seed cover', () => {
  it('keeps the root as cover when the first appended version failed', async () => {
    const recordId = randomUUID()
    const rootVersion = version({ id: randomUUID(), parentId: null, label: 'Original' })

    const failed: EditVersion = {
      ...version({ id: randomUUID(), parentId: null, label: 'Upscale 4x' }),
      status: 'failed',
    }

    await generations.saveGeneration(storedRecord(recordId))

    await append.appendEditVersion({ recordId, root: rootVersion, version: failed })

    const stored = await edits.readEditStack(recordId)

    expect(stored?.coverId).toBe(rootVersion.id)
  })
})

describe('append edit version on a deleted record', () => {
  it('rejects and removes the copied version when the generation was deleted', async () => {
    const recordId = randomUUID()

    await generations.saveGeneration(storedRecord(recordId))
    await generations.deleteGenerationFiles(recordId)

    const next = copiedVersion({ recordId, id: randomUUID(), label: 'Upscale 2x' })
    const dir = await writeCopiedVersion({ recordId, version: next })

    await expect(
      append.appendEditVersion({
        recordId,
        root: version({ id: randomUUID(), parentId: null, label: 'Original' }),
        version: next,
      }),
    ).rejects.toThrow(`No edit stack for ${recordId}`)

    expect(await exists(dir)).toBe(false)
    expect(await edits.readEditStack(recordId)).toBeNull()
  })

  it('rejects and removes the copied version when the image was deleted', async () => {
    const recordId = randomUUID()

    await images.saveImage(imageRecord(recordId))
    await images.deleteImageFiles(recordId)

    const next = copiedVersion({ recordId, id: randomUUID(), label: 'Restore faces' })
    const dir = await writeCopiedVersion({ recordId, version: next })

    await expect(
      append.appendEditVersion({
        recordId,
        root: version({ id: randomUUID(), parentId: null, label: 'Original' }),
        version: next,
      }),
    ).rejects.toThrow(`No edit stack for ${recordId}`)

    expect(await exists(dir)).toBe(false)
    expect(await edits.readEditStack(recordId)).toBeNull()
  })
})
