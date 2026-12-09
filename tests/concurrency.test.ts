import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as AppendModule from '@/server/edits/append-version'
import type * as QueueModule from '@/server/jobs/tool-queue'
import type * as StacksModule from '@/server/repos/edit-stacks'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `concurrency-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let appendEditVersion: typeof AppendModule.appendEditVersion
let cancelTool: typeof QueueModule.cancelTool
let cancelToolsForSource: typeof QueueModule.cancelToolsForSource
let stacks: typeof StacksModule
let tools: typeof ToolsModule
let TOOL_USER_REASON: string
let TOOL_SOURCE_DELETED_REASON: string

function toolRecord(params: {
  id?: string
  recordId: string
  versionId?: string
  status?: ToolRecord['status']
}): ToolRecord {
  const { id = randomUUID(), recordId, versionId, status = 'queued' } = params
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId },
    fromVersionId: versionId,
    inputs: { scale: 2 },
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function version(recordId: string, toolId: string): EditVersion {
  const id = randomUUID()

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

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  appendEditVersion = (await import('@/server/edits/append-version')).appendEditVersion
  const queue = await import('@/server/jobs/tool-queue')

  cancelTool = queue.cancelTool
  cancelToolsForSource = queue.cancelToolsForSource
  stacks = await import('@/server/repos/edit-stacks')
  tools = await import('@/server/repos/tools')
  const types = await import('@/core/tools/tool-types')

  TOOL_USER_REASON = types.TOOL_USER_REASON
  TOOL_SOURCE_DELETED_REASON = types.TOOL_SOURCE_DELETED_REASON
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('user cancel', () => {
  it('records why a queued run stopped', async () => {
    const { recordId } = await fixtures.createCard({ root: ROOT, width: 64, height: 64 })
    const record = toolRecord({ recordId })

    await tools.saveTool(record)
    await cancelTool(record.id)

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.reason).toBe(TOOL_USER_REASON)
  })

  it('leaves another queued run alone', async () => {
    const { recordId } = await fixtures.createCard({ root: ROOT, width: 64, height: 64 })
    const first = toolRecord({ recordId })
    const second = toolRecord({ recordId })

    await tools.saveTool(first)
    await tools.saveTool(second)
    await cancelTool(first.id)

    const other = await tools.getTool(second.id)

    expect(other?.status).toBe('queued')
    expect(other?.reason).toBeUndefined()
  })
})

describe('two runs on one version', () => {
  it('keeps both versions and the newest cover', async () => {
    const { recordId } = await fixtures.createCard({ root: ROOT, width: 64, height: 64 })
    const root = version(recordId, 'original')
    const afterCleanUp = version(recordId, 'clean-up')
    const afterUpscale = version(recordId, 'upscale')
    const stack: EditStack = { recordId, coverId: root.id, versions: [root] }

    await stacks.saveEditStack(stack)

    await Promise.all([
      appendEditVersion({ recordId, root, version: afterCleanUp }),
      appendEditVersion({ recordId, root, version: afterUpscale }),
    ])

    const saved = await stacks.readEditStack(recordId)

    const ids =
      saved?.versions.map((entry) => {
        return entry.id
      }) ?? []

    expect(ids).toContain(root.id)
    expect(ids).toContain(afterCleanUp.id)
    expect(ids).toContain(afterUpscale.id)
    expect(saved?.versions).toHaveLength(3)
  })
})

describe('source removed while a run waits', () => {
  it('cancels only the runs pinned to the deleted version', async () => {
    const { recordId } = await fixtures.createCard({ root: ROOT, width: 64, height: 64 })
    const pinned = version(recordId, 'original')
    const other = version(recordId, 'original')
    const matching = toolRecord({ recordId, versionId: pinned.id })
    const untouched = toolRecord({ recordId, versionId: other.id })

    await tools.saveTool(matching)
    await tools.saveTool(untouched)
    await cancelToolsForSource({ recordId, versionId: pinned.id })

    const cancelled = await tools.getTool(matching.id)
    const kept = await tools.getTool(untouched.id)

    expect(cancelled?.status).toBe('cancelled')
    expect(cancelled?.reason).toBe(TOOL_SOURCE_DELETED_REASON)
    expect(kept?.status).toBe('queued')
  })

  it('cancels every run when the whole record goes', async () => {
    const { recordId } = await fixtures.createCard({ root: ROOT, width: 64, height: 64 })
    const first = toolRecord({ recordId })
    const second = toolRecord({ recordId, versionId: randomUUID() })

    await tools.saveTool(first)
    await tools.saveTool(second)
    await cancelToolsForSource({ recordId })

    expect((await tools.getTool(first.id))?.status).toBe('cancelled')
    expect((await tools.getTool(second.id))?.status).toBe('cancelled')
  })
})
