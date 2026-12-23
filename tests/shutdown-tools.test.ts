import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ConstantsModule from '@/core/constants'
import { TOOL_APP_CLOSED_REASON } from '@/core/tools/tool-types'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'

import { makeTool, openToolsRepo, resetTools, waitForAbort } from './helpers/tools-fixture'

vi.mock('@/core/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof ConstantsModule>()

  return { ...actual, TOOL_CANCEL_WAIT_MS: 250 }
})

let repo: typeof ToolsRepo
let queue: typeof ToolQueueModule

beforeAll(async () => {
  repo = await openToolsRepo()
  queue = await import('@/server/jobs/tool-queue')
})

beforeEach(async () => {
  await resetTools()
})

describe('shutdown tool queue', () => {
  it('aborts an active local tool, awaits its settlement and records app-closed', async () => {
    const tool = makeTool({ status: 'running' })

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const aborted = Promise.withResolvers<void>()
    const settle = Promise.withResolvers<void>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      aborted.resolve()
      await settle.promise

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise

    let isShutdownDone = false

    const shutdown = queue.shutdownToolQueue().then(() => {
      isShutdownDone = true
    })

    await aborted.promise

    expect(queue.isToolQueueStopped()).toBe(true)
    expect(isShutdownDone).toBe(false)
    expect((await repo.getTool(tool.id))?.status).toBe('running')

    settle.resolve()
    await shutdown

    const saved = await repo.getTool(tool.id)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.reason).toBe(TOOL_APP_CLOSED_REASON)

    await running
  })

  it('resolves within the bound and marks a stuck tool cancel_unconfirmed', async () => {
    const tool = makeTool({ status: 'running', progress: 50 })

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()
    let starts = 0

    queue.configureToolQueue(async () => {
      starts += 1
      started.resolve()

      const stalled = new Promise<void>(() => {})

      await stalled

      return 'done'
    })

    void queue.startTool(tool.id)
    await started.promise

    await queue.shutdownToolQueue()

    const saved = await repo.getTool(tool.id)

    expect(queue.isToolQueueStopped()).toBe(true)
    expect(saved?.status).toBe('cancel_unconfirmed')
    expect(saved?.reason).toBe(TOOL_APP_CLOSED_REASON)
    expect(saved?.progress).toBeUndefined()

    const queued = makeTool({ status: 'queued' })

    await repo.saveTool(queued)
    await queue.startTool(queued.id)

    expect(starts).toBe(1)
    expect((await repo.getTool(queued.id))?.status).toBe('queued')
  })
})
