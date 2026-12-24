import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { cancelGeneration } from '@/server/jobs/generation-actions'
import { createInstalledModel } from '@/server/mlx/installed-models'
import { createMlxJob, isMlxJobFinal, type MlxJob } from '@/server/mlx/jobs'
import { mlxSystemEndpoint } from '@/server/mlx/system-endpoint'
import { startMlxServer } from '@/server/mlx/upai-server'
import { getGeneration, saveGeneration } from '@/server/repos/generations'

import { mlxModelFor } from './helpers/mlx-model'
import { storedRecord } from './helpers/stored-record'

const ID = 'abababab-abab-4bab-8bab-abababababab'
const REASON = 'The model ran out of ideas'

const worker = vi.hoisted(() => {
  return {
    run: (_signal: AbortSignal): Promise<void> => {
      return Promise.resolve()
    },
  }
})

vi.mock('@/server/mlx/worker', () => {
  return {
    runMlx: (params: { signal: AbortSignal }) => {
      return worker.run(params.signal)
    },
  }
})

const MODEL = { ...mlxModelFor('Lightricks/LTX-2.5'), id: 'late-ltx' }

/** A clip that is still active in History, whatever its job on this Mac does. */
async function startClip(): Promise<MlxJob> {
  const job = createMlxJob({
    model: MODEL,
    choice: { preset: null, loras: [], addOns: [] },
    settings: NO_SETTINGS,
    kind: 'video',
    prompt: 'a cat',
    width: 832,
    height: 480,
    seed: 1,
    seconds: 5,
    images: [],
    endImage: null,
    audio: null,
    references: [],
  })

  const now = new Date().toISOString()

  const stored = storedRecord(ID, {
    createdAt: now,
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
    job: { id: job.id, submittedAt: now },
  })

  await saveGeneration({ ...stored, input: { ...stored.input, presetId: 'custom.mlx.late-ltx' } })

  return job
}

async function ended(job: MlxJob): Promise<void> {
  await vi.waitFor(() => {
    expect(isMlxJobFinal(job)).toBe(true)
  })
}

beforeEach(async () => {
  await createInstalledModel(MODEL).catch(() => {})
  await startMlxServer()
  mlxSystemEndpoint.isStarting = false
  mlxSystemEndpoint.isEnabled = true
})

describe.each([
  ['answers', true],
  ['does not answer', false],
])('Cancel while the local server %s', (_name, isReachable) => {
  beforeEach(() => {
    mlxSystemEndpoint.isEnabled = isReachable
  })

  it('shows the failure of a run that had just failed, not a cancel', async () => {
    worker.run = () => {
      return Promise.reject(new Error(REASON))
    }

    await ended(await startClip())

    expect(await cancelGeneration(ID)).toBe('ended')

    const record = await getGeneration(ID)

    expect(record?.status).toBe('failed')
    expect(record?.error).toContain(REASON)
  })

  it('stops a run that is still going', async () => {
    worker.run = (signal) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('stopped'))
        })
      })
    }

    const job = await startClip()

    expect(await cancelGeneration(ID)).toBe('cancelled')
    expect((await getGeneration(ID))?.status).toBe('cancelled')
    expect(job.status).toBe('cancelled')
  })
})
