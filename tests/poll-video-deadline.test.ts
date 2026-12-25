import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { JobSnapshot } from '@/server/providers/types'

import { CUSTOM_VIDEO_MAX_WAIT_MS, MAX_JOB_AGE_MIN } from '../src/core/constants'
import { MLX_ENDPOINT_ID } from '../src/core/endpoints'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { storedRecord } from './helpers/stored-record'

const root = path.join(os.tmpdir(), `cf-poll-video-deadline-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = root

const getJob = vi.hoisted(() => {
  return vi.fn<() => Promise<JobSnapshot>>()
})

const cancel = vi.hoisted(() => {
  return vi.fn<(job: unknown) => Promise<void>>()
})

const queueDownload = vi.hoisted(() => {
  return vi.fn<(record: GenerationRecord) => Promise<void>>()
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpointSync: () => {
      return { id: 'cu1' }
    },
  }
})

vi.mock('@/server/providers/registry', () => {
  return {
    getVideoProvider: () => {
      return { getJob, cancel }
    },
  }
})

vi.mock('@/server/jobs/download-queue', () => {
  return { queueDownload }
})

const ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

const { processRecord } = await import('@/server/jobs/poll-record')
const { getGeneration, saveGeneration } = await import('@/server/repos/generations')

beforeAll(async () => {
  await fs.mkdir(path.join(root, 'videos'), { recursive: true })
})

beforeEach(() => {
  getJob.mockReset()
  cancel.mockReset()
  queueDownload.mockReset()

  cancel.mockResolvedValue(undefined)
  queueDownload.mockResolvedValue(undefined)
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function snapshot(status: JobSnapshot['status']): JobSnapshot {
  return {
    status,
    generationId: null,
    expiresAt: null,
    urls: null,
    usage: null,
    error: null,
  }
}

async function videoRecord(waitedMs: number, instanceId = 'cu1'): Promise<GenerationRecord> {
  const now = Date.now()
  const submittedAt = new Date(now - waitedMs).toISOString()

  const record = storedRecord(ID, {
    createdAt: new Date(now - waitedMs).toISOString(),
    status: 'in_progress',
    provider: 'custom',
    source: {
      kind: 'custom',
      instanceId,
      badge: null,
      presetTitle: 'Custom video',
      workflowName: null,
      endpointLabel: null,
      local: true,
    },
    job: { id: 'u-job-1', submittedAt },
  })

  await saveGeneration(record)

  return record
}

describe('custom video deadline', () => {
  it('cancels and fails a run at the video deadline', async () => {
    const record = await videoRecord(CUSTOM_VIDEO_MAX_WAIT_MS + 60_000)

    getJob.mockResolvedValue(snapshot('in_progress'))

    await processRecord(record)

    expect(cancel).toHaveBeenCalledWith({
      jobId: 'u-job-1',
      submittedAt: record.job?.submittedAt,
    })

    const saved = await getGeneration(ID)

    expect(saved?.status).toBe('failed')
    expect(saved?.error).toContain('did not finish')
  })

  it('keeps waiting under the video deadline', async () => {
    const record = await videoRecord(CUSTOM_VIDEO_MAX_WAIT_MS - 60_000)

    getJob.mockResolvedValue(snapshot('in_progress'))

    await processRecord(record)

    expect(cancel).not.toHaveBeenCalled()
    expect((await getGeneration(ID))?.status).toBe('in_progress')
  })

  it('gives a run on this Mac longer than a remote one', async () => {
    const record = await videoRecord(CUSTOM_VIDEO_MAX_WAIT_MS + 60_000, MLX_ENDPOINT_ID)

    getJob.mockResolvedValue(snapshot('in_progress'))

    await processRecord(record)

    expect(cancel).not.toHaveBeenCalled()
    expect((await getGeneration(ID))?.status).toBe('in_progress')
  })

  it('does not cancel a job that finished at the deadline', async () => {
    const record = await videoRecord(CUSTOM_VIDEO_MAX_WAIT_MS + 60_000)

    getJob.mockResolvedValue(snapshot('completed'))

    await processRecord(record)

    expect(cancel).not.toHaveBeenCalled()
    expect(queueDownload).toHaveBeenCalledTimes(1)
  })

  it('never ends a run on this Mac for the hours it waited', async () => {
    const waited = (MAX_JOB_AGE_MIN + 60) * 60_000

    getJob.mockResolvedValue(snapshot('pending'))
    await processRecord(await videoRecord(waited, MLX_ENDPOINT_ID))
    expect((await getGeneration(ID))?.status).toBe('pending')

    getJob.mockResolvedValue(snapshot('in_progress'))
    await processRecord(await videoRecord(waited, MLX_ENDPOINT_ID))
    expect((await getGeneration(ID))?.status).toBe('in_progress')
  })
})
