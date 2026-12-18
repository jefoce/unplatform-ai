import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import completedJob from '../docs/protocol/upai-1/fixtures/job-completed.json'

const mocks = vi.hoisted(() => {
  return {
    requestJson: vi.fn(),
    pollRemoteJob: vi.fn(),
    cancelRemoteJobQuietly: vi.fn(),
    recordHealthFromError: vi.fn(),
    recordHealthOk: vi.fn(),
  }
})

vi.mock('@/server/providers/custom/http', () => {
  return {
    requestHeaders: () => {
      return {}
    },
    requestJson: mocks.requestJson,
  }
})

vi.mock('@/server/providers/custom/job-client', () => {
  return {
    cancelRemoteJobQuietly: mocks.cancelRemoteJobQuietly,
    pollRemoteJob: mocks.pollRemoteJob,
  }
})

vi.mock('@/server/services/endpoint-health', () => {
  return {
    recordHealthFromError: mocks.recordHealthFromError,
    recordHealthOk: mocks.recordHealthOk,
  }
})

const { waitForToolJob } = await import('@/server/jobs/tool-run-poll')

const ENDPOINT = {
  id: 'ep1',
  label: 'Local',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
  enabled: true,
  pricing: { mode: 'model', usd: 0 },
  instanceId: 'pack-1',
  lastHealth: null,
} as unknown as CustomEndpoint

const PATHS = {
  submit: '/api/v1/images/jobs',
  read: (jobId: string) => {
    return `/api/v1/images/jobs/${jobId}`
  },
  cancel: (jobId: string) => {
    return `/api/v1/images/jobs/${jobId}/cancel`
  },
}

interface PollParams {
  read: () => Promise<unknown>
  onOk: (value: unknown) => void
}

beforeEach(() => {
  mocks.requestJson.mockReset()
  mocks.pollRemoteJob.mockReset()
  mocks.cancelRemoteJobQuietly.mockReset()
  mocks.recordHealthFromError.mockReset()
  mocks.recordHealthOk.mockReset()
  mocks.requestJson.mockResolvedValue(completedJob)

  mocks.pollRemoteJob.mockImplementation(async (params: unknown) => {
    const { read, onOk } = params as PollParams
    const job = await read()

    onOk(job)

    return job
  })
})

describe('custom tool poll timeout classification', () => {
  it('reads a tool job with the after_submit phase', async () => {
    await waitForToolJob({
      endpoint: ENDPOINT,
      jobId: completedJob.id,
      paths: PATHS,
      role: 'upscale',
      signal: new AbortController().signal,
    })

    expect(mocks.requestJson.mock.calls[0]?.[0]).toMatchObject({
      phase: 'after_submit',
      timeoutMs: expect.any(Number),
    })
  })
})
