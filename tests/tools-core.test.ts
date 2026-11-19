import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ToolQueue from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'

import {
  makeTool,
  markStatus,
  openToolsRepo,
  resetTools,
  waitForAbort,
} from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let queue: typeof ToolQueue

beforeAll(async () => {
  repo = await openToolsRepo()
  queue = await import('@/server/jobs/tool-queue')
})

beforeEach(async () => {
  await resetTools()
})

describe('tool repo', () => {
  it('writes one json file per id', async () => {
    const tool = makeTool({ status: 'completed' })

    const saved = await repo.saveTool(tool)
    const loaded = await repo.getTool(tool.id)
    const files = await repo.listTools()

    expect(saved.id).toBe(tool.id)
    expect(loaded?.role).toBe('upscale')
    expect(files).toHaveLength(1)
  })

  it('patches one record under its lock', async () => {
    const tool = makeTool()

    await repo.saveTool(tool)

    const patched = await repo.updateTool(tool.id, (current) => {
      return { ...current, status: 'running', progress: 25 }
    })

    expect(patched?.status).toBe('running')
    expect(patched?.progress).toBe(25)
  })
})

describe('tool queue', () => {
  it('runs a queued record once', async () => {
    const tool = makeTool()
    const calls: string[] = []

    await repo.saveTool(tool)

    queue.configureToolQueue(async (id) => {
      calls.push(id)

      await markStatus({ repo, id, status: 'completed' })

      return 'done'
    })

    await queue.startTool(tool.id)

    expect(calls).toEqual([tool.id])
    expect((await repo.getTool(tool.id))?.status).toBe('completed')
  })

  it('does not start a terminal record', async () => {
    const tool = makeTool({ status: 'completed' })
    const calls: string[] = []

    await repo.saveTool(tool)

    queue.configureToolQueue(async (id) => {
      calls.push(id)

      return 'done'
    })

    await queue.startTool(tool.id)

    expect(calls).toEqual([])
  })

  it('cancels a running record', async () => {
    const tool = makeTool()

    await repo.saveTool(tool)

    queue.configureToolQueue(async (id, signal) => {
      await markStatus({ repo, id, status: 'running' })
      await waitForAbort(signal)

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await vi.waitFor(async () => {
      expect((await repo.getTool(tool.id))?.status).toBe('running')
    })

    await queue.cancelTool(tool.id)
    await running

    expect((await repo.getTool(tool.id))?.status).toBe('cancelled')
  })
})
