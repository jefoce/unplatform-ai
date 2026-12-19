import { randomUUID } from 'node:crypto'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ToolQueue from '@/server/jobs/tool-queue'
import { createToolQueue } from '@/server/jobs/tool-queue'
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

  it('lists queued, waiting, running, downloading and saving tools as active', async () => {
    const active = ['queued', 'waiting', 'running', 'downloading', 'saving'] as const
    const completed = makeTool({ status: 'completed' })
    const unconfirmed = makeTool({ status: 'cancel_unconfirmed' })

    const activeTools = active.map((status) => {
      return makeTool({ status })
    })

    for (const tool of [...activeTools, completed, unconfirmed]) {
      await repo.saveTool(tool)
    }

    const listed = await repo.listActiveTools()

    const ids = listed.map((tool) => {
      return tool.id
    })

    for (const tool of activeTools) {
      expect(ids).toContain(tool.id)
    }

    expect(ids).not.toContain(completed.id)
    expect(ids).not.toContain(unconfirmed.id)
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

  it('runs one job when resume and start race in the boot window', async () => {
    const tool = makeTool()
    const calls: string[] = []
    const signals: AbortSignal[] = []

    const loads = Promise.withResolvers<void>()

    const queue = createToolQueue({
      key: `bootRace:${randomUUID()}`,
      load: async () => {
        await loads.promise

        return tool
      },
      list: async () => {
        return [tool]
      },
    })

    queue.configure(async (id, signal) => {
      calls.push(id)
      signals.push(signal)
      await waitForAbort(signal)

      return 'done'
    })

    const resuming = queue.resume()
    const starting = queue.start(tool.id)

    loads.resolve()

    await vi.waitFor(() => {
      expect(calls).toEqual([tool.id])
    })

    expect(queue.isOwned(tool.id)).toBe(true)

    await queue.cancel(tool.id)
    await Promise.all([resuming, starting])

    expect(signals[0]?.aborted).toBe(true)
    expect(calls).toEqual([tool.id])
    expect(queue.isOwned(tool.id)).toBe(false)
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
