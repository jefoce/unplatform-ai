import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { createMlxJob, isMlxJobFinal, type MlxJob, stopMlxJob } from '@/server/mlx/jobs'

import { MLX_MODEL } from './helpers/mlx-model'

const state = vi.hoisted(() => {
  return { installed: [] as unknown[], ran: [] as { model: { loadBits: number | null } }[] }
})

vi.mock('@/server/mlx/installed-models', async (original) => {
  return {
    ...(await original<object>()),
    listInstalledModels: () => {
      return Promise.resolve(state.installed)
    },
  }
})

vi.mock('@/server/mlx/worker', () => {
  return {
    runMlx: (params: { model: { loadBits: number | null } }) => {
      state.ran.push(params)

      return Promise.resolve()
    },
  }
})

const ADD_ON: MlxInstalledModel = { ...MLX_MODEL, id: 'fix', name: 'Remove the fine grid' }

async function runWith(addOns: readonly MlxInstalledModel[]): Promise<MlxJob> {
  const job = createMlxJob({
    model: MLX_MODEL,
    choice: { preset: null, loras: [], addOns },
    settings: NO_SETTINGS,
    kind: 'image',
    prompt: 'a cat',
    width: 1024,
    height: 1024,
    seed: 1,
    seconds: null,
    images: [],
    endImage: null,
    audio: null,
    references: [],
  })

  await vi.waitFor(() => {
    expect(isMlxJobFinal(job)).toBe(true)
  })

  return job
}

beforeEach(() => {
  state.ran = []
})

describe('a run that waited in the queue', () => {
  it('uses the model as it was, also after an edit', async () => {
    state.installed = [{ ...MLX_MODEL, loadBits: 4 }]

    expect((await runWith([])).status).toBe('completed')
    expect(state.ran[0]?.model.loadBits).toBeNull()
  })

  it('names the add-on that was deleted, before anything loads', async () => {
    state.installed = [MLX_MODEL]
    const job = await runWith([ADD_ON])

    expect(job.error).toContain('Remove the fine grid was deleted')
    expect(state.ran).toEqual([])
  })

  it('ends without the local server, but keeps a result that is there', async () => {
    state.installed = [MLX_MODEL]
    const done = await runWith([])

    expect(stopMlxJob(done.id)).toBe(false)
    expect(done.status).toBe('completed')
    // A run of an earlier session. Nothing of it is left to end.
    expect(stopMlxJob('unknown')).toBe(true)
  })

  it('keeps the reason of a run that failed just before Cancel', async () => {
    state.installed = []
    const failed = await runWith([])

    expect(stopMlxJob(failed.id)).toBe(false)
    expect(failed.status).toBe('failed')
    expect(failed.error).toContain('was deleted')
  })
})
