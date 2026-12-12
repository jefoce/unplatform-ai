import { randomUUID } from 'node:crypto'
import type * as FsPromises from 'node:fs/promises'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as SweepModule from '@/server/fs/temp-sweep'
import type * as ReconcileModule from '@/server/jobs/tool-reconcile'
import type * as MasksModule from '@/server/masks/files'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as ToolsModule from '@/server/repos/tools'

const control = vi.hoisted(() => {
  return {
    failRename: false,
    partialWrite: false,
  }
})

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>()

  const writeFile: typeof actual.writeFile = async (file, data, options) => {
    if (control.partialWrite) {
      const bytes = Buffer.isBuffer(data)
        ? data.subarray(0, 8)
        : Buffer.from(String(data)).subarray(0, 8)

      await actual.writeFile(file, bytes, options)

      throw new Error('crash during write')
    }

    return actual.writeFile(file, data, options)
  }

  return {
    ...actual,
    default: {
      ...actual,
      writeFile,
      rename: async (from: string, to: string) => {
        if (control.failRename) {
          throw new Error('crash before rename')
        }

        return actual.rename(from, to)
      },
    },
  }
})

const ROOT = path.join(os.tmpdir(), `fault-injection-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let masks: typeof MasksModule
let sweep: typeof SweepModule
let stacks: typeof EditStacksModule
let reconcile: typeof ReconcileModule
let tools: typeof ToolsModule

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

function stackOf(recordId: string, versions: EditVersion[]): EditStack {
  return { recordId, coverId: versions[0]?.id ?? '', versions }
}

function version(id: string, recordId: string, toolId: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId,
    file: `edits/${recordId}/${id}.png`,
    width: 16,
    height: 16,
    hasAlpha: false,
    label: toolId,
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}

function savingRecord(params: { id: string; recordId: string; file: string }): ToolRecord {
  const { id, recordId, file } = params
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'clean_up',
    engine: 'builtin',
    source: { recordKind: 'image', recordId },
    inputs: { engine: 'fast', maskId: randomUUID() },
    status: 'saving',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [{ index: 0, kind: 'image', file, role: 'primary' }],
  }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  masks = await import('@/server/masks/files')
  sweep = await import('@/server/fs/temp-sweep')
  stacks = await import('@/server/repos/edit-stacks')
  reconcile = await import('@/server/jobs/tool-reconcile')
  tools = await import('@/server/repos/tools')
})

afterAll(async () => {
  control.failRename = false
  control.partialWrite = false
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('mask upload atomicity', () => {
  it('leaves no mask under a valid id when the rename fails', async () => {
    control.failRename = true

    try {
      await expect(masks.writeMaskBytes(PNG_BYTES)).rejects.toThrow('crash before rename')
    } finally {
      control.failRename = false
    }

    const files = await fs.readdir(path.join(ROOT, 'masks')).catch(() => {
      return [] as string[]
    })

    expect(
      files.filter((name) => {
        return name.endsWith('.png')
      }),
    ).toEqual([])
  })

  it('leaves no half-written mask when the write dies mid-file', async () => {
    control.partialWrite = true

    try {
      await expect(masks.writeMaskBytes(PNG_BYTES)).rejects.toThrow('crash during write')
    } finally {
      control.partialWrite = false
    }

    const files = await fs.readdir(path.join(ROOT, 'masks')).catch(() => {
      return [] as string[]
    })

    expect(
      files.filter((name) => {
        return name.endsWith('.png')
      }),
    ).toEqual([])

    expect(
      files.filter((name) => {
        return name.includes('.tmp-')
      }),
    ).toEqual([])
  })

  it('sweeps a temp mask left by a crash before a boot', async () => {
    const dir = path.join(ROOT, 'masks')
    const temp = path.join(dir, `${randomUUID()}.png.tmp-${randomUUID()}`)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(temp, PNG_BYTES)

    await sweep.sweepInterruptedTemps()

    const files = await fs.readdir(dir)

    expect(files).not.toContain(path.basename(temp))
  })
})

describe('edit version written before the stack entry', () => {
  it('drops the orphan file on boot and keeps the referenced one', async () => {
    const recordId = randomUUID()
    const root = version(randomUUID(), recordId, 'original')
    const referenced = version(randomUUID(), recordId, 'original')
    const orphanId = randomUUID()
    const dir = path.join(ROOT, 'edits', recordId)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(ROOT, referenced.file), PNG_BYTES)
    await fs.writeFile(path.join(dir, `${orphanId}.png`), PNG_BYTES)
    await stacks.saveEditStack(stackOf(recordId, [root, referenced]))

    await sweep.sweepInterruptedTemps()

    const files = await fs.readdir(dir)

    expect(files).toContain(path.basename(referenced.file))
    expect(files).not.toContain(`${orphanId}.png`)
  })
})

describe('record that points to a missing file', () => {
  it('fails the saving run instead of completing it', async () => {
    const recordId = randomUUID()

    const record = savingRecord({
      id: randomUUID(),
      recordId,
      file: path.join(ROOT, 'edits', recordId, `${randomUUID()}.png`),
    })

    await tools.saveTool(record)
    await reconcile.completeSaving(record.id)

    const settled = await tools.getTool(record.id)

    expect(settled?.status).toBe('failed')
    expect(settled?.error).toContain('missing file')
    expect(await stacks.readEditStack(recordId)).toBeNull()
  })
})

describe('cover after a version is deleted', () => {
  it('moves the cover to a surviving version', async () => {
    const recordId = randomUUID()
    const root = version(randomUUID(), recordId, 'original')
    const runVersion = version(randomUUID(), recordId, randomUUID())

    const stack: EditStack = {
      recordId,
      coverId: runVersion.id,
      versions: [root, runVersion],
    }

    await stacks.saveEditStack(stack)
    await fs.mkdir(path.join(ROOT, 'edits', recordId), { recursive: true })
    await fs.writeFile(path.join(ROOT, runVersion.file), PNG_BYTES)

    const record: ToolRecord = {
      ...savingRecord({ id: runVersion.toolId, recordId, file: path.join(ROOT, runVersion.file) }),
      status: 'completed',
    }

    await reconcile.removeRunArtifacts(record)

    const saved = await stacks.readEditStack(recordId)

    expect(
      saved?.versions.map((entry) => {
        return entry.id
      }),
    ).toEqual([root.id])

    expect(saved?.coverId).toBe(root.id)
  })
})
