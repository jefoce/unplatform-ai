import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as ToolRetention from '@/server/jobs/tool-retention'
import type * as EditStacksRepo from '@/server/repos/edit-stacks'
import type * as ToolsRepo from '@/server/repos/tools'

import { makeTool, openToolsRepo, resetTools, TOOLS_DIR } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let stacks: typeof EditStacksRepo
let retention: typeof ToolRetention

const OLD = new Date(Date.now() - UPLOAD_CLEANUP_MS - 60_000).toISOString()

let stamp = Date.now()

/**
 * Writes straight to disk so saveTool cannot refresh updatedAt.
 * The directory mtime moves forward so the index reloads the write.
 */
async function storeTool(tool: ToolRecord): Promise<void> {
  await fs.writeFile(path.join(TOOLS_DIR, `${tool.id}.json`), JSON.stringify(tool))
  stamp += 1000
  await fs.utimes(TOOLS_DIR, new Date(stamp), new Date(stamp))
}

/**
 * Fills the tools directory with plain completed records.
 */
async function seed(count: number): Promise<void> {
  await resetTools()

  for (let index = 0; index < count; index += 1) {
    const tool = makeTool({ id: randomUUID(), status: 'completed' })

    await fs.writeFile(path.join(TOOLS_DIR, `${tool.id}.json`), JSON.stringify(tool))
  }

  stamp += 1000
  await fs.utimes(TOOLS_DIR, new Date(stamp), new Date(stamp))
}

/**
 * Times the cold list read for a seeded tools directory.
 */
async function measure(count: number): Promise<number> {
  await seed(count)
  const started = performance.now()
  const records = await repo.listTools()
  const elapsed = performance.now() - started

  expect(records).toHaveLength(count)

  return elapsed
}

function savedOutput() {
  return { index: 0, kind: 'image' as const, file: 'images/out.png', role: 'primary' as const }
}

function sourceStack(recordId: string, toolId: string): EditStack {
  const id = randomUUID()

  return {
    recordId,
    coverId: id,
    versions: [
      {
        id,
        parentId: null,
        toolId,
        file: `edits/${recordId}/out.png`,
        width: 10,
        height: 10,
        hasAlpha: false,
        label: 'Upscale',
        createdAt: OLD,
        status: 'completed',
      },
    ],
  }
}

beforeAll(async () => {
  repo = await openToolsRepo()
  stacks = await import('@/server/repos/edit-stacks')
  retention = await import('@/server/jobs/tool-retention')
})

beforeEach(async () => {
  await resetTools()
})

describe('tool record retention', () => {
  it('prunes an old cancelled run with no output', async () => {
    const tool = makeTool({ status: 'cancelled', updatedAt: OLD, outputs: [] })

    await storeTool(tool)

    expect(await retention.sweepStaleToolRecords()).toBe(1)
    expect(await repo.getTool(tool.id)).toBeNull()
  })

  it('prunes an old failed run with no output', async () => {
    const tool = makeTool({ status: 'failed', updatedAt: OLD, outputs: [] })

    await storeTool(tool)

    expect(await retention.sweepStaleToolRecords()).toBe(1)
    expect(await repo.getTool(tool.id)).toBeNull()
  })

  it('keeps a recent cancelled run', async () => {
    const tool = makeTool({ status: 'cancelled', outputs: [] })

    await storeTool(tool)

    expect(await retention.sweepStaleToolRecords()).toBe(0)
    expect(await repo.getTool(tool.id)).not.toBeNull()
  })

  it('keeps an old run that saved an output', async () => {
    const tool = makeTool({ status: 'cancelled', updatedAt: OLD, outputs: [savedOutput()] })

    await storeTool(tool)

    expect(await retention.sweepStaleToolRecords()).toBe(0)
    expect(await repo.getTool(tool.id)).not.toBeNull()
  })

  it('keeps an old run that saved a record', async () => {
    const tool = makeTool({ status: 'failed', updatedAt: OLD, savedAs: randomUUID() })

    await storeTool(tool)

    expect(await retention.sweepStaleToolRecords()).toBe(0)
    expect(await repo.getTool(tool.id)).not.toBeNull()
  })

  it('keeps an old run a record version still names', async () => {
    const sourceRecordId = randomUUID()

    const tool = makeTool({
      status: 'failed',
      updatedAt: OLD,
      source: { recordKind: 'image', recordId: sourceRecordId },
    })

    await storeTool(tool)
    await stacks.saveEditStack(sourceStack(sourceRecordId, tool.id))

    expect(await retention.sweepStaleToolRecords()).toBe(0)
    expect(await repo.getTool(tool.id)).not.toBeNull()
  })

  it('prunes an old no-output run whose source version names another run', async () => {
    const sourceRecordId = randomUUID()

    const tool = makeTool({
      status: 'failed',
      updatedAt: OLD,
      source: { recordKind: 'image', recordId: sourceRecordId },
    })

    await storeTool(tool)
    await stacks.saveEditStack(sourceStack(sourceRecordId, randomUUID()))

    expect(await retention.sweepStaleToolRecords()).toBe(1)
    expect(await repo.getTool(tool.id)).toBeNull()
  })
})

describe.skipIf(process.env.TOOL_RETENTION_BENCH !== '1')('tool list read', () => {
  it('reads 150 and 5000 records', async () => {
    const small = await measure(150)
    const large = await measure(5000)

    console.log(`[tool-retention] list 150=${small.toFixed(1)}ms 5000=${large.toFixed(1)}ms`)
  }, 120_000)
})
