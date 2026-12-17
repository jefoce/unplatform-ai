import { beforeAll, describe, expect, it } from 'vitest'

import type { SetStatusParams } from '@/server/jobs/tool-status-store'
import type * as ToolsRepo from '@/server/repos/tools'

import { makeTool, openToolsRepo, resetTools } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let setStatus: (params: SetStatusParams) => Promise<void>

beforeAll(async () => {
  repo = await openToolsRepo()

  ;({ setStatus } = await import('@/server/jobs/tool-status-store'))
})

describe('setStatus', () => {
  it('clears progress, ETA, wait and queue on a cancelled run', async () => {
    await resetTools()

    const record = makeTool({
      status: 'running',
      progress: 40,
      etaSeconds: 12,
      waitingFor: 'model',
      queuePosition: 3,
    })

    await repo.saveTool(record)
    await setStatus({ id: record.id, status: 'cancelled', reason: 'user' })

    const saved = await repo.getTool(record.id)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.progress).toBeUndefined()
    expect(saved?.etaSeconds).toBeUndefined()
    expect(saved?.waitingFor).toBeUndefined()
    expect(saved?.queuePosition).toBeUndefined()
  })

  it('keeps progress while the run is still active', async () => {
    await resetTools()

    const record = makeTool({ status: 'running', progress: 40, etaSeconds: 12 })

    await repo.saveTool(record)
    await setStatus({ id: record.id, status: 'running' })

    const saved = await repo.getTool(record.id)

    expect(saved?.progress).toBe(40)
    expect(saved?.etaSeconds).toBe(12)
  })
})
