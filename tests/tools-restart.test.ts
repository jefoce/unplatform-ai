import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { TOOL_APP_CLOSED_REASON, TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolQueueTypes from '@/server/jobs/tool-queue-types'
import type * as ToolReconcile from '@/server/jobs/tool-reconcile'
import type * as EditStacksRepo from '@/server/repos/edit-stacks'
import type * as ToolsRepo from '@/server/repos/tools'
import type * as ToolRunOutputs from '@/server/tools/tool-run-outputs'

import { makeTool, markStatus, openToolsRepo, resetTools, TOOLS_DIR } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let queue: typeof ToolQueueModule
let reconcile: typeof ToolReconcile
let outputs: typeof ToolRunOutputs
let stacks: typeof EditStacksRepo

beforeAll(async () => {
  repo = await openToolsRepo()
  queue = await import('@/server/jobs/tool-queue')
  reconcile = await import('@/server/jobs/tool-reconcile')
  outputs = await import('@/server/tools/tool-run-outputs')
  stacks = await import('@/server/repos/edit-stacks')
})

beforeEach(async () => {
  await resetTools()
})

function runner(seen: string[]): ToolQueueTypes.ToolRunner {
  return async (id) => {
    const current = await repo.getTool(id)

    seen.push(current?.status ?? 'missing')

    await markStatus({ repo, id, status: 'completed' })

    return 'done'
  }
}

describe('restart actions', () => {
  it('picks the action for each status and engine', () => {
    expect(reconcile.restartActionOf(makeTool({ status: 'queued' }))).toBe('cancel')
    expect(reconcile.restartActionOf(makeTool({ status: 'waiting' }))).toBe('cancel')

    expect(reconcile.restartActionOf(makeTool({ status: 'running', engine: 'builtin' }))).toBe(
      'cancel',
    )

    expect(reconcile.restartActionOf(makeTool({ status: 'queued', engine: 'custom' }))).toBe(
      'start',
    )

    expect(reconcile.restartActionOf(makeTool({ status: 'waiting', engine: 'custom' }))).toBe(
      'start',
    )

    expect(reconcile.restartActionOf(makeTool({ status: 'running', engine: 'custom' }))).toBe(
      'fail',
    )

    expect(
      reconcile.restartActionOf(
        makeTool({ status: 'running', engine: 'custom', sessionId: 'session-one' }),
      ),
    ).toBe('resume')

    expect(reconcile.restartActionOf(makeTool({ status: 'saving' }))).toBe('recheck')
    expect(reconcile.restartActionOf(makeTool({ status: 'completed' }))).toBe('none')
  })
})

describe('resume tools', () => {
  it('cancels a builtin run left by the last process', async () => {
    const tool = makeTool({ status: 'running', engine: 'builtin' })
    const seen: string[] = []
    const scratchDir = outputs.runScratchDirPath(tool.id)

    await fs.mkdir(scratchDir, { recursive: true })
    await fs.writeFile(path.join(scratchDir, 'frame-000000.png'), 'bytes')
    await repo.saveTool(tool)
    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    const result = await repo.getTool(tool.id)

    expect(result?.status).toBe('cancelled')
    expect(result?.reason).toBe(TOOL_APP_CLOSED_REASON)
    expect(result?.error).toBeUndefined()
    expect(seen).toEqual([])

    await expect(fs.access(scratchDir)).rejects.toThrow()
  })

  it('starts no builtin runner after a quit', async () => {
    const seen: string[] = []

    await repo.saveTool(makeTool({ status: 'queued' }))
    await repo.saveTool(makeTool({ status: 'waiting' }))
    await repo.saveTool(makeTool({ status: 'running' }))

    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    expect(seen).toEqual([])
  })
})

describe('resume remote tools', () => {
  it('resumes polling a remote job in place', async () => {
    const tool = makeTool({ status: 'running', engine: 'custom', sessionId: 'session-one' })
    const seen: string[] = []

    await repo.saveTool(tool)
    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    await vi.waitFor(async () => {
      expect((await repo.getTool(tool.id))?.status).toBe('completed')
    })

    expect(seen).toEqual(['running'])
  })

  it('returns while a resumed run is still running', async () => {
    const tool = makeTool({
      status: 'running',
      engine: 'custom',
      sessionId: 'session-one',
    })

    await repo.saveTool(tool)

    const gateControl: { release: (() => void) | null } = { release: null }

    const gate = new Promise<void>((resolve) => {
      gateControl.release = resolve
    })

    let hasStarted = false
    let hasEnded = false

    queue.configureToolQueue(async (id) => {
      hasStarted = true
      await gate
      await markStatus({ repo, id, status: 'completed' })
      hasEnded = true

      return 'done'
    })

    let hasResolved = false

    const resuming = reconcile.resumeTools().then(() => {
      hasResolved = true
    })

    await vi.waitFor(() => {
      expect(hasStarted).toBe(true)
      expect(hasResolved).toBe(true)
    })

    expect(hasEnded).toBe(false)

    gateControl.release?.()
    await resuming

    await vi.waitFor(() => {
      expect(hasEnded).toBe(true)
      expect(queue.isToolOwned(tool.id)).toBe(false)
    })
  })

  it('fails a custom job that never recorded its submit', async () => {
    const tool = makeTool({ status: 'running', engine: 'custom' })
    const seen: string[] = []

    await repo.saveTool(tool)
    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    const result = await repo.getTool(tool.id)

    expect(seen).toEqual([])
    expect(result?.status).toBe('failed')
    expect(result?.error).toBe(TOOL_STOPPED_MESSAGE)
  })
})

describe('resume saving records', () => {
  it('fails a saving record whose file is missing', async () => {
    const tool = makeTool({
      status: 'saving',
      outputs: [
        {
          index: 0,
          kind: 'image',
          file: path.join(TOOLS_DIR, 'missing.png'),
          role: 'primary',
        },
      ],
    })

    await repo.saveTool(tool)
    await reconcile.resumeTools()

    const result = await repo.getTool(tool.id)

    expect(result?.status).toBe('failed')
    expect(result?.error).toContain('missing.png')
  })

  it('completes a saving record whose file exists', async () => {
    const file = path.join(TOOLS_DIR, 'done.png')

    await fs.writeFile(file, 'image')

    const tool = makeTool({
      status: 'saving',
      outputs: [{ index: 0, kind: 'image', file, role: 'primary' }],
    })

    await repo.saveTool(tool)
    await reconcile.resumeTools()

    expect((await repo.getTool(tool.id))?.status).toBe('completed')
  })

  it('completes a saving no-faces record that has no output', async () => {
    const tool = makeTool({
      status: 'saving',
      role: 'restore',
      engine: 'builtin',
      outcome: 'no-faces',
      outputs: [],
    })

    await repo.saveTool(tool)
    await reconcile.resumeTools()

    const result = await repo.getTool(tool.id)

    expect(result?.status).toBe('completed')
    expect(result?.outcome).toBe('no-faces')
    expect(result?.outputs).toEqual([])
  })
})

describe('complete saving records', () => {
  it('drops the version and outputs of a run cancelled while saving', async () => {
    const recordId = randomUUID()
    const versionId = randomUUID()

    const tool = makeTool({
      status: 'saving',
      source: { recordKind: 'image', recordId },
      outputs: [
        {
          index: 0,
          kind: 'image',
          file: path.join(TOOLS_DIR, `${versionId}.png`),
          role: 'primary',
        },
      ],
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

    await repo.updateTool(tool.id, (current) => {
      return { ...current, status: 'cancelled' }
    })

    await reconcile.completeSaving(tool.id)

    expect(await stacks.readEditStack(recordId)).toBeNull()

    expect((await repo.getTool(tool.id))?.outputs).toEqual([])
  })
})
