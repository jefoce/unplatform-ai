import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type * as ToolQueue from '@/server/jobs/tool-queue'
import type * as ToolReconcile from '@/server/jobs/tool-reconcile'
import type * as ToolsRepo from '@/server/repos/tools'

import { makeTool, markStatus, openToolsRepo, resetTools, TOOLS_DIR } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let queue: typeof ToolQueue
let reconcile: typeof ToolReconcile

beforeAll(async () => {
  repo = await openToolsRepo()
  queue = await import('@/server/jobs/tool-queue')
  reconcile = await import('@/server/jobs/tool-reconcile')
})

beforeEach(async () => {
  await resetTools()
})

function runner(seen: string[]): ToolQueue.ToolRunner {
  return async (id) => {
    const current = await repo.getTool(id)

    seen.push(current?.status ?? 'missing')

    await markStatus({ repo, id, status: 'completed' })

    return 'done'
  }
}

describe('restart rules', () => {
  it('picks the action for each status and engine', () => {
    expect(reconcile.restartActionOf(makeTool({ status: 'queued' }))).toBe('start')

    expect(reconcile.restartActionOf(makeTool({ status: 'running', engine: 'builtin' }))).toBe(
      'requeue',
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

  it('restarts a local job from queued', async () => {
    const tool = makeTool({ status: 'running', engine: 'builtin' })
    const seen: string[] = []

    await repo.saveTool(tool)
    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    expect(seen).toEqual(['queued'])
  })

  it('resumes polling a remote job in place', async () => {
    const tool = makeTool({ status: 'running', engine: 'custom', sessionId: 'session-one' })
    const seen: string[] = []

    await repo.saveTool(tool)
    queue.configureToolQueue(runner(seen))
    await reconcile.resumeTools()

    expect(seen).toEqual(['running'])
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
    expect(result?.error).toBe(reconcile.TOOL_STOPPED_MESSAGE)
  })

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
})
