/* eslint-disable max-lines, max-lines-per-function -- route cancel cases share one fixture */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ToolIdRoute from '@/app/api/tools/[id]/route'
import type * as ConstantsModule from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as ToolQueue from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'
import type * as ToolRunOutputs from '@/server/tools/tool-run-outputs'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), `cf-tool-delete-cancel-${process.pid}-`))
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const mocks = vi.hoisted(() => {
  return {
    cancelRemote: vi.fn(),
    endpoint: {
      id: 'cu1',
      label: 'CU1',
      badge: 'CU1',
      baseUrl: 'http://127.0.0.1:8188',
      enabled: true,
      pricing: { mode: 'model' as const, usd: 0 },
      instanceId: null,
      lastHealth: null,
    },
  }
})

vi.mock('@/core/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof ConstantsModule>()

  return { ...actual, TOOL_CANCEL_WAIT_MS: 250 }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/providers/custom/job-client', () => {
  return {
    cancelRemoteJobQuietly: mocks.cancelRemote,
    pollRemoteJob: vi.fn(),
  }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpoint: async (id: string) => {
      return id === mocks.endpoint.id ? mocks.endpoint : null
    },
    getEndpointSync: (id: string) => {
      return id === mocks.endpoint.id ? mocks.endpoint : null
    },
    getEndpointsSync: () => {
      return [mocks.endpoint]
    },
    getEndpointToken: () => {
      return null
    },
  }
})

let repo: typeof ToolsRepo
let queue: typeof ToolQueue
let route: typeof ToolIdRoute
let runOutputs: typeof ToolRunOutputs

const TOOLS_DIR = path.join(ROOT, 'tools')

async function load(): Promise<void> {
  repo = await import('@/server/repos/tools')
  queue = await import('@/server/jobs/tool-queue')
  route = await import('@/app/api/tools/[id]/route')
  runOutputs = await import('@/server/tools/tool-run-outputs')
}

await load()

beforeEach(async () => {
  mocks.cancelRemote.mockReset()

  await fs.rm(TOOLS_DIR, { recursive: true, force: true })
  await fs.mkdir(TOOLS_DIR, { recursive: true })
})

afterAll(async () => {
  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

function request(method: string, url: string): Request {
  return new Request(url, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
    },
  })
}

function context(id: string) {
  return { params: Promise.resolve({ id }) }
}

function toolRecord(overrides: Partial<ToolRecord> = {}): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'custom',
    source: { recordKind: 'image', recordId: randomUUID() },
    fromVersionId: null,
    inputs: { scale: 2 },
    binding: {
      provider: 'custom',
      endpointId: 'cu1',
      modelId: 'model-one',
      pricing: { mode: 'model', usd: 0 },
    },
    status: 'running',
    sessionId: 'job-1',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
    ...overrides,
  }
}

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      resolve()
    })
  })
}

async function scratchFile(toolId: string): Promise<string> {
  const dir = runOutputs.runScratchDirPath(toolId)

  await fs.mkdir(dir, { recursive: true })

  const file = path.join(dir, 'part.bin')

  await fs.writeFile(file, 'partial')

  return file
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

describe('DELETE /api/tools/[id] cancel wait', () => {
  it('waits for the provider cancel acknowledgement and run settlement before removing a remote tool', async () => {
    const tool = toolRecord({ status: 'running', sessionId: 'job-live' })
    const scratch = await scratchFile(tool.id)

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const aborted = Promise.withResolvers<void>()
    const settle = Promise.withResolvers<void>()
    const ack = Promise.withResolvers<boolean>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      aborted.resolve()
      await settle.promise

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise

    mocks.cancelRemote.mockImplementation(() => {
      return ack.promise
    })

    let isSettled = false

    const deleting = route
      .DELETE(request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`), context(tool.id))
      .then((response) => {
        isSettled = true

        return response
      })

    await vi.waitFor(
      () => {
        expect(mocks.cancelRemote).toHaveBeenCalledTimes(1)
      },
      { interval: 5 },
    )

    expect(mocks.cancelRemote.mock.calls[0]?.[0]).toMatchObject({
      endpoint: expect.objectContaining({ id: 'cu1' }),
      path: '/api/v1/images/jobs/job-live/cancel',
    })

    expect(mocks.cancelRemote.mock.calls[0]?.[0].timeoutMs).toBeGreaterThan(0)

    await aborted.promise

    expect(await repo.getTool(tool.id)).not.toBeNull()
    expect(isSettled).toBe(false)

    ack.resolve(true)
    await flush()

    expect(isSettled).toBe(false)
    expect(await repo.getTool(tool.id)).not.toBeNull()
    expect(await exists(scratch)).toBe(true)

    settle.resolve()
    const response = await deleting

    expect(response.status).toBe(204)
    expect(await repo.getTool(tool.id)).toBeNull()
    expect(await exists(scratch)).toBe(false)

    await running
  })

  it('aborts a local run and removes the record after the run settles', async () => {
    const tool = toolRecord({
      engine: 'builtin',
      binding: undefined,
      sessionId: undefined,
      status: 'running',
    })

    const scratch = await scratchFile(tool.id)

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const settle = Promise.withResolvers<void>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      await settle.promise

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise

    let isSettled = false

    const deleting = route
      .DELETE(request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`), context(tool.id))
      .then((response) => {
        isSettled = true

        return response
      })

    await vi.waitFor(
      async () => {
        expect((await repo.getTool(tool.id))?.status).toBe('running')
      },
      { interval: 5 },
    )

    await flush()

    expect(isSettled).toBe(false)
    expect(await repo.getTool(tool.id)).not.toBeNull()
    expect(await exists(scratch)).toBe(true)
    expect(mocks.cancelRemote).not.toHaveBeenCalled()

    settle.resolve()

    const response = await deleting

    expect(response.status).toBe(204)
    expect(await repo.getTool(tool.id)).toBeNull()
    expect(await exists(scratch)).toBe(false)

    await running
  })

  it('keeps the record and marks cancel_unconfirmed when the provider and run never settle', async () => {
    const tool = toolRecord({
      status: 'running',
      sessionId: 'job-hang',
      progress: 35,
      etaSeconds: 12,
      waitingFor: 'model',
      queuePosition: 2,
    })

    const scratch = await scratchFile(tool.id)

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()
    const never = new Promise<never>(() => {})

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)
      await never

      return 'done'
    })

    void queue.startTool(tool.id)
    await started.promise

    mocks.cancelRemote.mockImplementation(() => {
      return new Promise<boolean>(() => {})
    })

    const response = await route.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    expect(response.status).toBe(409)

    const body: unknown = await response.json()

    expect(JSON.stringify(body)).toMatch(/cancel.*not.*confirm|provider/i)

    const saved = await repo.getTool(tool.id)

    expect(saved?.status).toBe('cancel_unconfirmed')
    expect(saved?.reason).toBe('user')
    expect(saved?.progress).toBeUndefined()
    expect(saved?.etaSeconds).toBeUndefined()
    expect(saved?.waitingFor).toBeUndefined()
    expect(saved?.queuePosition).toBeUndefined()
    expect(await exists(scratch)).toBe(true)

    const retry = await route.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    expect(retry.status).toBe(409)
    expect((await repo.getTool(tool.id))?.status).toBe('cancel_unconfirmed')
    expect(await exists(scratch)).toBe(true)
  })

  it('does not delete without a provider acknowledgement and retries cancel on a later delete', async () => {
    const tool = toolRecord({ status: 'running', sessionId: 'job-retry' })

    await repo.saveTool(tool)

    const started = Promise.withResolvers<void>()

    queue.configureToolQueue(async (_id, signal) => {
      started.resolve()
      await waitForAbort(signal)

      return 'done'
    })

    const running = queue.startTool(tool.id)

    await started.promise
    mocks.cancelRemote.mockResolvedValueOnce(false)

    const first = await route.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    expect(first.status).toBe(409)
    expect((await repo.getTool(tool.id))?.status).toBe('cancel_unconfirmed')

    await running

    mocks.cancelRemote.mockResolvedValueOnce(true)

    const second = await route.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    expect(second.status).toBe(204)
    expect(await repo.getTool(tool.id)).toBeNull()
    expect(mocks.cancelRemote).toHaveBeenCalledTimes(2)
  })
})
