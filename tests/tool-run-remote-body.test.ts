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
    cancelRemoteJobQuietly: vi.fn(),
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

const SOURCE = {
  type: 'image_url',
  image_url: { url: `upai-upload:${'a'.repeat(64)}` },
}

const MASK = {
  index: 1,
  image_index: 1,
  url: `upai-upload:${'b'.repeat(64)}`,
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

function submittedBody(): Record<string, unknown> {
  const call = mocks.requestJson.mock.calls[0]?.[0]

  return JSON.parse(String(call.init.body)) as Record<string, unknown>
}

let current: ToolRecord

beforeEach(() => {
  mocks.loadTool.mockReset()
  mocks.updateTool.mockReset()
  mocks.requestJson.mockReset()
  mocks.pollRemoteJob.mockReset()
  mocks.getEndpoint.mockReset()
  mocks.maskWireFor.mockReset()
  mocks.sourceReferenceFor.mockReset()

  mocks.getEndpoint.mockResolvedValue({ id: 'cu1' })
  mocks.maskWireFor.mockResolvedValue([MASK])
  mocks.sourceReferenceFor.mockResolvedValue(SOURCE)
  mocks.pollRemoteJob.mockResolvedValue(completedJob)

  mocks.requestJson.mockResolvedValue({
    id: completedJob.id,
    status: 'pending',
    polling_url: 'http://local/poll',
  })

  mocks.updateTool.mockImplementation(
    async (_id: string, patch: (record: ToolRecord) => unknown) => {
      return patch(current)
    },
  )
})

describe('custom tool submit body', () => {
  it('sends the source as input reference slot 1 on the image job route', async () => {
    const record = toolRecord('upscale')

    current = record

    mocks.loadTool.mockResolvedValue(record)

    await runRemoteTool(record.id, new AbortController().signal)

    const call = mocks.requestJson.mock.calls[0]?.[0]
    const body = submittedBody()

    expect(call.path).toBe('/api/v1/images/jobs')
    expect(body.input_references).toEqual([SOURCE])
    expect(body.masks).toEqual([MASK])
    expect(body.tool_options).toEqual(record.toolOptions)
    expect(body).not.toHaveProperty('inputs')
    expect(body).not.toHaveProperty('source')
  })

  it('submits a video tool on the video route', async () => {
    const record = toolRecord('smooth_motion')

    current = record

    mocks.loadTool.mockResolvedValue(record)

    await runRemoteTool(record.id, new AbortController().signal)

    expect(mocks.requestJson.mock.calls[0]?.[0].path).toBe('/api/v1/videos')
  })

  it('marks the remote tool submit request as after_submit', async () => {
    const record = toolRecord('upscale')

    current = record

    mocks.loadTool.mockResolvedValue(record)

    await runRemoteTool(record.id, new AbortController().signal)

    expect(mocks.requestJson.mock.calls[0]?.[0].phase).toBe('after_submit')
  })
})
