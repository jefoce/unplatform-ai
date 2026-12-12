import { randomUUID } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'

const mocks = vi.hoisted(() => {
  return {
    loadTool: vi.fn(),
    updateTool: vi.fn(),
    requestJson: vi.fn(),
    cancelRemoteJob: vi.fn(),
    getEndpoint: vi.fn(),
    maskWireFor: vi.fn(),
    sourceReferenceFor: vi.fn(),
  }
})

vi.mock('@/server/repos/tools', () => {
  return { loadTool: mocks.loadTool, updateTool: mocks.updateTool }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return { getEndpoint: mocks.getEndpoint }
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
    pollRemoteJob: vi.fn(),
    cancelRemoteJobQuietly: mocks.cancelRemoteJob,
  }
})

vi.mock('@/server/services/endpoint-health', () => {
  return { recordHealthFromError: vi.fn(), recordHealthOk: vi.fn() }
})

vi.mock('@/server/services/instance-limiter', () => {
  return {
    instanceLimiter: () => {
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

vi.mock('@/server/jobs/tool-run-outputs', () => {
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

function customRecord(): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'custom',
    source: { recordKind: 'image', recordId: 'record-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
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

beforeEach(() => {
  mocks.loadTool.mockReset()
  mocks.updateTool.mockReset()
  mocks.requestJson.mockReset()
  mocks.cancelRemoteJob.mockReset()
  mocks.getEndpoint.mockReset()
  mocks.maskWireFor.mockReset()
  mocks.sourceReferenceFor.mockReset()

  mocks.maskWireFor.mockResolvedValue([])

  mocks.sourceReferenceFor.mockResolvedValue({
    type: 'image_url',
    image_url: { url: `upai-upload:${'a'.repeat(64)}` },
  })

  mocks.getEndpoint.mockResolvedValue({ id: 'cu1' })
  mocks.cancelRemoteJob.mockResolvedValue(undefined)
})

describe('runRemoteTool abort', () => {
  it('cancels a job submitted after the signal aborted', async () => {
    let record = customRecord()
    const controller = new AbortController()

    mocks.loadTool.mockImplementation(async () => {
      return record
    })

    mocks.updateTool.mockImplementation(
      async (_id: string, patch: (current: ToolRecord) => ToolRecord | null) => {
        const next = patch(record)

        if (next === null) {
          return null
        }

        record = next

        return record
      },
    )

    mocks.requestJson.mockImplementation(async () => {
      controller.abort()

      return { id: randomUUID(), status: 'pending', polling_url: 'http://local/poll' }
    })

    await runRemoteTool(record.id, controller.signal)

    expect(mocks.requestJson).toHaveBeenCalledTimes(1)
    expect(mocks.requestJson.mock.calls[0]?.[0].init.signal).toBeUndefined()
    expect(mocks.cancelRemoteJob).toHaveBeenCalledTimes(1)
    expect(record.status).toBe('cancelled')
    expect(record.sessionId).toBeTruthy()
  })
})
