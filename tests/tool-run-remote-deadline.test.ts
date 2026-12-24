import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'

import completedJob from '../docs/protocol/upai-1/fixtures/job-completed.json'

const mocks = vi.hoisted(() => {
  return {
    loadTool: vi.fn(),
    updateTool: vi.fn(),
    requestJson: vi.fn(),
    pollRemoteJob: vi.fn(),
    cancelRemoteJobQuietly: vi.fn(),
    getEndpoint: vi.fn(),
    maskWireFor: vi.fn(),
    sourceReferenceFor: vi.fn(),
  }
})

vi.mock('@/server/repos/tools', () => {
  return { loadTool: mocks.loadTool, updateTool: mocks.updateTool }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpoint: mocks.getEndpoint,
    endpointQueueKey: (endpoint: { id: string }) => {
      return endpoint.id
    },
  }
})

vi.mock('@/server/providers/custom/http', () => {
  return {
    requestJson: mocks.requestJson,
    requestHeaders: () => {
      return {}
    },
  }
})

vi.mock('@/server/providers/custom/job-client', () => {
  return {
    pollRemoteJob: mocks.pollRemoteJob,
    cancelRemoteJobQuietly: mocks.cancelRemoteJobQuietly,
  }
})

vi.mock('@/server/health/endpoint-health', () => {
  return { recordHealthFromError: vi.fn(), recordHealthOk: vi.fn() }
})

vi.mock('@/server/health/instance-limiter', () => {
  return {
    instanceSubmitLimiter: () => {
      return {
        run: <T>(task: () => Promise<T>) => {
          return task()
        },
      }
    },
  }
})

vi.mock('@/server/tools/mask/run', () => {
  return {
    maskWireFor: mocks.maskWireFor,
    mockMaskRunOutputs: vi.fn(),
    saveMaskRunResult: vi.fn(),
  }
})

vi.mock('@/server/tools/source-ref', () => {
  return { sourceReferenceFor: mocks.sourceReferenceFor }
})

vi.mock('@/server/jobs/tool-reconcile', () => {
  return { completeSaving: vi.fn() }
})

vi.mock('@/server/tools/tool-run-outputs', () => {
  return { outputsOf: vi.fn() }
})

vi.mock('@/server/config/mock-mode', () => {
  return {
    isCustomEndpointMockMode: () => {
      return false
    },
  }
})

const { runRemoteTool } = await import('@/server/jobs/tool-run-remote')

const { CUSTOM_IMAGE_MAX_WAIT_MS, CUSTOM_VIDEO_MAX_WAIT_MS } = await import('@/core/constants')

const SOURCE = {
  type: 'image_url',
  image_url: { url: `upai-upload:${'a'.repeat(64)}` },
}

function toolInputs(role: ToolRecord['role']): ToolInputs {
  if (role === 'smooth_motion') {
    return { mode: '2x' }
  }

  return { scale: 2 }
}

function toolSource(role: ToolRecord['role']): ToolRecord['source'] {
  if (role === 'smooth_motion') {
    return { recordKind: 'video', recordId: 'record-one' }
  }

  return { recordKind: 'image', recordId: 'record-one' }
}

function toolRecord(role: ToolRecord['role']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'custom',
    source: toolSource(role),
    fromVersionId: null,
    inputs: toolInputs(role),
    toolOptions: { 'upscale.model': 'realesr-anime6b' },
    binding: {
      provider: 'custom',
      endpointId: 'cu1',
      modelId: 'model-one',
      pricing: { mode: 'model', usd: 0 },
    },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

let current: ToolRecord

beforeEach(() => {
  mocks.loadTool.mockReset()
  mocks.updateTool.mockReset()
  mocks.requestJson.mockReset()
  mocks.pollRemoteJob.mockReset()
  mocks.cancelRemoteJobQuietly.mockReset()
  mocks.getEndpoint.mockReset()
  mocks.maskWireFor.mockReset()
  mocks.sourceReferenceFor.mockReset()

  mocks.getEndpoint.mockResolvedValue({ id: 'cu1' })
  mocks.maskWireFor.mockResolvedValue([])
  mocks.sourceReferenceFor.mockResolvedValue(SOURCE)
  mocks.pollRemoteJob.mockResolvedValue(completedJob)
  mocks.cancelRemoteJobQuietly.mockResolvedValue(true)

  mocks.requestJson.mockResolvedValue({
    id: completedJob.id,
    status: 'pending',
    polling_url: 'http://local/poll',
  })

  mocks.updateTool.mockImplementation(
    async (_id: string, patch: (record: ToolRecord) => unknown) => {
      const next = patch(current)

      if (next === null) {
        return null
      }

      current = next as ToolRecord

      return current
    },
  )
})

async function run(role: ToolRecord['role']): Promise<void> {
  const record = toolRecord(role)

  current = record

  mocks.loadTool.mockResolvedValue(record)

  await runRemoteTool(record.id, new AbortController().signal)
}

describe('custom tool deadline', () => {
  it('waits the video bound for a video role and the image bound for an image role', async () => {
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)

    await run('smooth_motion')

    const videoDeadline = mocks.pollRemoteJob.mock.calls[0]?.[0].deadline

    expect(videoDeadline).toBe(now + CUSTOM_VIDEO_MAX_WAIT_MS)

    mocks.pollRemoteJob.mockClear()

    await run('upscale')

    const imageDeadline = mocks.pollRemoteJob.mock.calls[0]?.[0].deadline

    expect(imageDeadline).toBe(now + CUSTOM_IMAGE_MAX_WAIT_MS)

    clock.mockRestore()
  })

  it('cancels the remote job on the video deadline', async () => {
    mocks.pollRemoteJob.mockImplementation(
      async (params: { onTimeout: (error: unknown) => Promise<unknown> }) => {
        return params.onTimeout(null)
      },
    )

    await run('smooth_motion')

    expect(mocks.cancelRemoteJobQuietly).toHaveBeenCalledWith({
      endpoint: { id: 'cu1' },
      path: `/api/v1/videos/${completedJob.id}/cancel`,
    })

    expect(current.status).toBe('failed')
    expect(current.error).toBe('upai:internal: Tool job did not finish in time')
  })
})
