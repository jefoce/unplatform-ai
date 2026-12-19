import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as QueueModule from '@/server/jobs/tool-queue'
import type * as RegistryModule from '@/server/jobs/tool-registry'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as ToolsModule from '@/server/repos/tools'
import type * as TaskModule from '@/server/tools/tool-local-task'

import { waitFor } from './helpers/wait-for'

const ROOT = path.join(os.tmpdir(), `cf-tools-waiting-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let runLocalTool: typeof RunLocalModule.runLocalTool
let runLocalToolTask: typeof TaskModule.runLocalToolTask
let cancelTool: typeof QueueModule.cancelTool
let registry: typeof RegistryModule
let tools: typeof ToolsModule

let releaseGate = (): void => {
  // Replaced by the test that holds the first run open.
}

function toolRecord(id: string): ToolRecord {
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-1' },
    inputs: { scale: 2 },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'tools'), { recursive: true })

  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  runLocalToolTask = (await import('@/server/tools/tool-local-task')).runLocalToolTask
  cancelTool = (await import('@/server/jobs/tool-queue')).cancelTool
  registry = await import('@/server/jobs/tool-registry')
  tools = await import('@/server/repos/tools')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('one local tool at a time', () => {
  it('marks the second run waiting for the running tool', async () => {
    const original = registry.LOCAL_TOOL_RUNNERS.upscale

    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })

    registry.LOCAL_TOOL_RUNNERS.upscale = async () => {
      await gate

      return []
    }

    try {
      const firstId = randomUUID()
      const secondId = randomUUID()

      await tools.saveTool(toolRecord(firstId))
      await tools.saveTool(toolRecord(secondId))

      const first = runLocalTool(firstId, new AbortController().signal)

      await waitFor(async () => {
        return (await tools.getTool(firstId))?.status === 'running'
      })

      const second = runLocalTool(secondId, new AbortController().signal)

      await waitFor(async () => {
        return (await tools.getTool(secondId))?.status === 'waiting'
      })

      expect((await tools.getTool(secondId))?.waitingFor).toBe('Upscale')
      expect((await tools.getTool(secondId))?.queuePosition).toBe(1)

      releaseGate()
      await Promise.all([first, second])

      const settled = await tools.getTool(secondId)

      expect(settled?.status).not.toBe('waiting')
      expect(settled?.waitingFor).toBeUndefined()
      expect(settled?.queuePosition).toBeUndefined()
    } finally {
      releaseGate()
      registry.LOCAL_TOOL_RUNNERS.upscale = original
    }
  })
})

describe('live waiting list', () => {
  it('rewrites every waiting position when the queue moves', async () => {
    const original = registry.LOCAL_TOOL_RUNNERS.upscale

    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })

    registry.LOCAL_TOOL_RUNNERS.upscale = async () => {
      await gate

      return []
    }

    try {
      const firstId = randomUUID()
      const secondId = randomUUID()
      const thirdId = randomUUID()

      await tools.saveTool(toolRecord(firstId))
      await tools.saveTool(toolRecord(secondId))
      await tools.saveTool(toolRecord(thirdId))

      const first = runLocalTool(firstId, new AbortController().signal)

      await waitFor(
        async () => {
          return (await tools.getTool(firstId))?.status === 'running'
        },
        { timeoutMs: 15_000 },
      )

      const second = runLocalTool(secondId, new AbortController().signal)
      const third = runLocalTool(thirdId, new AbortController().signal)

      await waitFor(
        async () => {
          const queued = await tools.getTool(thirdId)

          return queued?.queuePosition === 2 && queued.waitingFor === 'Upscale'
        },
        { timeoutMs: 15_000 },
      )

      expect((await tools.getTool(secondId))?.queuePosition).toBe(1)
      expect((await tools.getTool(thirdId))?.queuePosition).toBe(2)
      expect((await tools.getTool(thirdId))?.waitingFor).toBe('Upscale')

      await cancelTool(secondId)

      await waitFor(
        async () => {
          return (await tools.getTool(thirdId))?.queuePosition === 1
        },
        { timeoutMs: 15_000 },
      )

      expect((await tools.getTool(secondId))?.status).toBe('cancelled')
      expect((await tools.getTool(secondId))?.queuePosition).toBeUndefined()
      expect((await tools.getTool(thirdId))?.queuePosition).toBe(1)

      releaseGate()
      await Promise.all([first, second, third])
    } finally {
      releaseGate()
      registry.LOCAL_TOOL_RUNNERS.upscale = original
    }
  }, 20_000)
})

describe('clean up preview in the queue', () => {
  it('counts a clean up preview as the active tool', async () => {
    const original = registry.LOCAL_TOOL_RUNNERS.upscale

    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })

    registry.LOCAL_TOOL_RUNNERS.upscale = async () => {
      return []
    }

    try {
      const preview = runLocalToolTask(async () => {
        await gate
      }, 'Clean up preview')

      const toolId = randomUUID()

      await tools.saveTool(toolRecord(toolId))

      const run = runLocalTool(toolId, new AbortController().signal)

      await waitFor(
        async () => {
          return (await tools.getTool(toolId))?.waitingFor === 'Clean up preview'
        },
        { timeoutMs: 15_000 },
      )

      expect((await tools.getTool(toolId))?.waitingFor).toBe('Clean up preview')

      releaseGate()
      await Promise.all([preview, run])
    } finally {
      releaseGate()
      registry.LOCAL_TOOL_RUNNERS.upscale = original
    }
  }, 20_000)
})
