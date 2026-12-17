import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { storedRecord } from './helpers/stored-record'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-edit-summary-repair-'))

process.env.STORAGE_ROOT = root

const edits = await import('../src/server/repos/edit-stacks')
const summary = await import('../src/server/edits/record-summary')
const generations = await import('../src/server/repos/generations')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function rootVersion(id: string, recordId: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'original',
    file: `videos/${recordId}.mp4`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

describe('edit summary repair', () => {
  it('repairs a stale cover that is missing from its stack', async () => {
    const recordId = randomUUID()
    const rootId = randomUUID()
    const staleCoverId = randomUUID()

    const stack: EditStack = {
      recordId,
      coverId: rootId,
      versions: [rootVersion(rootId, recordId)],
    }

    await generations.saveGeneration(
      storedRecord(recordId, {
        edits: { count: 4, coverId: staleCoverId, hasAlpha: false },
      }),
    )

    await edits.saveEditStack(stack)

    const repaired = await summary.repairEditSummaries()
    const stored = await generations.loadGeneration(recordId)

    expect(repaired).toBe(1)
    expect(stored?.edits?.coverId).toBe(rootId)
    expect(stored?.edits?.count).toBe(1)
  })
})
