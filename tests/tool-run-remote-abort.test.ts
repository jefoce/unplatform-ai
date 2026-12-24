import { randomUUID } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as LimiterModule from '@/server/sync/limiter'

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
    pollRemoteJob: vi.fn(),
    cancelRemoteJobQuietly: mocks.cancelRemoteJob,
  }
})

vi.mock('@/server/health/endpoint-health', () => {
  return { recordHealthFromError: vi.fn(), recordHealthOk: vi.fn() }
})

vi.mock('@/server/health/instance-limiter', async () => {
  const { createLimiter } = await vi.importActual<typeof LimiterModule>('@/server/sync/limiter')

  return {
    instanceSubmitLimiter: () => {
      return createLimiter('tool-abort-test', 1)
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

const { createLimiter } = await import('@/server/sync/limiter')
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
  mocks.cancelRemoteJob.mockResolvedValue(true)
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

  it('sends nothing for a job cancelled while it waits for a slot', async () => {
    let record = customRecord()
    const controller = new AbortController()
    const slot = Promise.withResolvers<void>()

    mocks.loadTool.mockImplementation(async () => {
      return record
    })

    mocks.updateTool.mockImplementation(
      async (_id: string, patch: (current: ToolRecord) => ToolRecord | null) => {
        record = patch(record) ?? record

        return record
      },
    )

    const holder = createLimiter('tool-abort-test', 1).run(() => {
      return slot.promise
    })

    const run = runRemoteTool(record.id, controller.signal)

    await vi.waitFor(() => {
      expect(mocks.sourceReferenceFor).toHaveBeenCalled()
    })

    controller.abort()
    await run

    expect(record.status).toBe('cancelled')

    slot.resolve()
    await holder

    expect(mocks.requestJson).not.toHaveBeenCalled()
    expect(mocks.cancelRemoteJob).not.toHaveBeenCalled()
  })
})
