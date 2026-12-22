/* eslint-disable max-lines, max-lines-per-function -- route cancel cases share one mock provider fixture */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ConstantsModule from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { JobSnapshot } from '@/server/providers/types'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), `cf-tool-cancel-mock-${process.pid}-`))
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const TOOLS_DIR = path.join(ROOT, 'tools')

process.env.STORAGE_ROOT = ROOT
delete process.env.CUSTOM_ENDPOINT_MOCK

await fs.mkdir(path.join(ROOT, 'data'), { recursive: true })

await fs.writeFile(
  path.join(ROOT, 'data', 'endpoints.json'),
  JSON.stringify({
    version: 1,
    badgeCounter: 1,
    endpoints: [
      {
        id: 'mock-ready',
        label: 'Mock ComfyUI',
        badge: 'CU1',
        baseUrl: 'http://127.0.0.1:8188',
        enabled: true,
        pricing: { mode: 'model', usd: 0 },
        instanceId: 'mock-ready',
        lastHealth: null,
      },
    ],
  }),
)

vi.mock('@/core/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof ConstantsModule>()

  return { ...actual, TOOL_CANCEL_WAIT_MS: 300 }
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return null
    },
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
  }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

const { createCustomMockVideoProvider } = await import('@/server/providers/mock/custom-video')
const { customMockFixtures } = await import('@/server/providers/mock/custom-fixtures')

const { __resetMockReachabilityForTests: resetReachability } =
  await import('@/server/providers/mock/custom-mock-state')

const { VIDEO_PRESETS } = await import('@/core/presets')
const { DELETE } = await import('@/app/api/tools/[id]/route')
const queue = await import('@/server/jobs/tool-queue')
const tools = await import('@/server/repos/tools')
const runOutputs = await import('@/server/tools/tool-run-outputs')
const { runRemoteTool } = await import('@/server/jobs/tool-run-remote')

const PRESET = VIDEO_PRESETS[0]

function videoInput(prompt: string) {
  return {
    presetId: PRESET.id,
    tab: 'frames' as const,
    prompt,
    audio: false,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: null,
    frames: { start: null, end: null },
    references: [],
    seed: null,
  }
}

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

function toolRecord(jobId: string): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'smooth_motion',
    engine: 'custom',
    source: { recordKind: 'video', recordId: randomUUID() },
    fromVersionId: null,
    inputs: { mode: '2x' },
    binding: {
      provider: 'custom',
      endpointId: 'mock-ready',
      modelId: 'wan22-i2v',
      pricing: { mode: 'model', usd: 0 },
    },
    status: 'queued',
    progress: 35,
    sessionId: jobId,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function jobPayload(jobId: string, snapshot: JobSnapshot): unknown {
  const base = customMockFixtures().jobs.inProgress
  const progress = base.progress

  return {
    ...base,
    id: jobId,
    status: snapshot.status,
    urls: snapshot.urls,
    error: snapshot.error,
    progress:
      snapshot.progress === undefined
        ? progress
        : {
            ...progress,
            percent: snapshot.progress.percent,
            queue_position: snapshot.progress.queuePosition,
            waiting_on: snapshot.progress.waitingOn ?? 'pack_queue',
          },
  }
}

function waitForAbort(signal: AbortSignal | null | undefined): Promise<void> {
  if (signal === null || signal === undefined) {
    return Promise.resolve()
  }

  if (signal.aborted) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    signal.addEventListener(
      'abort',
      () => {
        resolve()
      },
      { once: true },
    )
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
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve)
  })
}

beforeEach(async () => {
  fetchMock.mockReset()
  resetReachability()
  await fs.rm(TOOLS_DIR, { recursive: true, force: true })
  await fs.mkdir(TOOLS_DIR, { recursive: true })
  queue.configureToolQueue(runRemoteTool)
})

afterAll(async () => {
  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

async function cancelMockJob(
  provider: ReturnType<typeof createCustomMockVideoProvider>,
  jobId: string,
  submittedAt: string,
): Promise<void> {
  if (provider.cancel === undefined) {
    throw new Error('The mock video provider has no cancel')
  }

  await provider.cancel({ jobId, submittedAt })
}

async function submitMockJob(prompt = '[slow]') {
  const provider = createCustomMockVideoProvider({ instanceId: 'mock-ready' })

  const submitted = await provider.submit({
    preset: PRESET,
    input: videoInput(prompt),
    media: {},
  })

  return { provider, jobId: submitted.jobId }
}

describe('tool cancel wait with the mock custom provider', () => {
  it('awaits the mock provider cancel ack and run settlement before deleting', async () => {
    const { provider, jobId } = await submitMockJob()
    const tool = toolRecord(jobId)
    const scratch = await scratchFile(tool.id)
    const submittedAt = new Date().toISOString()

    await tools.saveTool(tool)

    const pollStarted = Promise.withResolvers<void>()
    const cancelStarted = Promise.withResolvers<void>()
    const cancelAck = Promise.withResolvers<void>()
    const cancelDone = Promise.withResolvers<void>()
    const settleGate = Promise.withResolvers<void>()
    let cancelCalls = 0

    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input))

      if (url.pathname.endsWith('/cancel')) {
        cancelCalls += 1
        cancelStarted.resolve()
        await cancelAck.promise
        await cancelMockJob(provider, jobId, submittedAt)
        cancelDone.resolve()

        return new Response(null, { status: 204 })
      }

      if (url.pathname.endsWith(`/${jobId}`)) {
        pollStarted.resolve()
        await waitForAbort(init?.signal)
        await cancelDone.promise
        await settleGate.promise
        const snapshot = await provider.getJob({ jobId, submittedAt })

        return Response.json(jobPayload(jobId, snapshot))
      }

      throw new Error(`Unexpected fetch ${url.pathname}`)
    })

    const running = queue.startTool(tool.id)

    await pollStarted.promise

    let isSettled = false

    const deleting = DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    ).then((response) => {
      isSettled = true

      return response
    })

    await cancelStarted.promise

    expect(cancelCalls).toBe(1)
    expect(isSettled).toBe(false)
    expect(await tools.getTool(tool.id)).not.toBeNull()
    expect(await exists(scratch)).toBe(true)

    cancelAck.resolve()
    await cancelDone.promise
    await flush()

    expect(isSettled).toBe(false)
    expect(await tools.getTool(tool.id)).not.toBeNull()
    expect(await exists(scratch)).toBe(true)

    settleGate.resolve()

    const response = await deleting

    expect(response.status).toBe(204)
    expect(await tools.getTool(tool.id)).toBeNull()
    expect(await exists(scratch)).toBe(false)
    expect((await provider.getJob({ jobId, submittedAt })).status).toBe('cancelled')

    await running
  })

  it('keeps the record cancel_unconfirmed and retries without ack while never deleting', async () => {
    const { provider, jobId } = await submitMockJob()
    const tool = toolRecord(jobId)
    const scratch = await scratchFile(tool.id)
    const submittedAt = new Date().toISOString()

    await tools.saveTool(tool)

    const pollStarted = Promise.withResolvers<void>()
    const cancelStarted = Promise.withResolvers<void>()
    let cancelCalls = 0

    fetchMock.mockImplementation(async (input) => {
      const url = new URL(String(input))

      if (url.pathname.endsWith('/cancel')) {
        cancelCalls += 1
        cancelStarted.resolve()
        await cancelMockJob(provider, jobId, submittedAt)

        return await new Promise<Response>(() => {})
      }

      if (url.pathname.endsWith(`/${jobId}`)) {
        pollStarted.resolve()

        return await new Promise<Response>(() => {})
      }

      throw new Error(`Unexpected fetch ${url.pathname}`)
    })

    void queue.startTool(tool.id)
    await pollStarted.promise

    const first = await DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    expect(first.status).toBe(409)
    expect((await tools.getTool(tool.id))?.status).toBe('cancel_unconfirmed')
    expect((await tools.getTool(tool.id))?.progress).toBeUndefined()
    expect(await exists(scratch)).toBe(true)
    expect((await provider.getJob({ jobId, submittedAt })).status).toBe('cancelled')
    expect(cancelCalls).toBe(1)

    cancelStarted.resolve()

    const second = await DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${tool.id}`),
      context(tool.id),
    )

    await cancelStarted.promise

    expect(second.status).toBe(409)
    expect(cancelCalls).toBe(2)
    expect((await tools.getTool(tool.id))?.status).toBe('cancel_unconfirmed')
    expect(await exists(scratch)).toBe(true)
  })
})
