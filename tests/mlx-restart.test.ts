import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { MLX_INTERRUPTED_TEXT } from '@/core/provider-errors/app'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { processRecord } from '@/server/jobs/poll-record'
import { startMlx } from '@/server/mlx/service'
import { mlxSystemEndpoint } from '@/server/mlx/system-endpoint'
import { getGeneration, saveGeneration } from '@/server/repos/generations'

import { storedRecord } from './helpers/stored-record'

const ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

const engine = vi.hoisted(() => {
  return { isOld: false, installs: 0 }
})

vi.mock('@/server/mlx/engine', async (original) => {
  return {
    ...(await original<object>()),
    hasOldMlxEngine: () => {
      return Promise.resolve(engine.isOld)
    },
    isMlxEngineInstalled: () => {
      return Promise.resolve(false)
    },
    startMlxEngineInstall: () => {
      engine.installs += 1
    },
  }
})

async function runBeforeRestart(): Promise<GenerationRecord> {
  const submittedAt = new Date(Date.now() - 3_600_000).toISOString()

  const record = storedRecord(ID, {
    createdAt: submittedAt,
    status: 'in_progress',
    provider: 'custom',
    source: {
      kind: 'custom',
      instanceId: MLX_ENDPOINT_ID,
      badge: null,
      presetTitle: 'LTX-2.5',
      workflowName: null,
      endpointLabel: null,
      local: true,
    },
    job: { id: 'job-1', submittedAt },
  })

  await saveGeneration(record)

  return record
}

async function statusAfterPoll(): Promise<GenerationRecord | null> {
  await processRecord(await runBeforeRestart())

  return getGeneration(ID)
}

beforeEach(() => {
  engine.isOld = false
  engine.installs = 0
  mlxSystemEndpoint.isStarting = true
})

describe('a clip of this Mac when the app starts again', () => {
  it('waits while the engine starts, and ends only when there is none', async () => {
    expect((await statusAfterPoll())?.status).toBe('in_progress')

    await startMlx()

    const ended = await statusAfterPoll()

    expect(ended?.status).toBe('failed')
    expect(ended?.error).toBe(MLX_INTERRUPTED_TEXT)
  })

  it('waits as long as the engine is being updated', async () => {
    engine.isOld = true
    await startMlx()

    expect(engine.installs).toBe(1)
    expect((await statusAfterPoll())?.status).toBe('in_progress')
  })
})
