import { randomUUID } from 'node:crypto'

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type * as ToolReconcile from '@/server/jobs/tool-reconcile'
import type * as EditStacksRepo from '@/server/repos/edit-stacks'
import type * as ToolsRepo from '@/server/repos/tools'

import { makeTool, openToolsRepo, resetTools } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let reconcile: typeof ToolReconcile
let stacks: typeof EditStacksRepo

beforeAll(async () => {
  repo = await openToolsRepo()
  reconcile = await import('@/server/jobs/tool-reconcile')
  stacks = await import('@/server/repos/edit-stacks')
})

beforeEach(async () => {
  await resetTools()
})

describe('cancelled builtin runs', () => {
  it('drops the versions the run wrote before the quit', async () => {
    const recordId = randomUUID()
    const versionId = randomUUID()

    const tool = makeTool({
      status: 'running',
      engine: 'builtin',
      source: { recordKind: 'image', recordId },
    })

    const version: EditVersion = {
      id: versionId,
      parentId: null,
      toolId: tool.id,
      file: `edits/${recordId}/${versionId}.png`,
      width: 40,
      height: 20,
      hasAlpha: false,
      label: 'Upscale 2x',
      createdAt: new Date().toISOString(),
      status: 'completed',
    }

    await stacks.saveEditStack({ recordId, coverId: version.id, versions: [version] })
    await repo.saveTool(tool)
    await reconcile.resumeTools()

    expect(await stacks.readEditStack(recordId)).toBeNull()
  })
})
