import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it } from 'vitest'

import { isVersionAtLeast, PACK_COMMAND } from '@/core/api/pack-install'
import { installPack } from '@/server/services/pack-install'

interface FakeOptions {
  hasManager?: boolean

  /** What Manager writes into its history for our task. */
  outcome?: { state: string; message?: string }
  isBusy?: boolean

  /** How often the start call drops the connection before it works. */
  startFailures?: number

  /** How often the history answers 503 before it works. */
  historyFailures?: number

  /** Manager restarted and forgot its queue after the first try. */
  isQueueLost?: boolean

  /** Status of our health route once the restart is done. */
  healthAfter?: number

  /** What the health route says about itself. */
  health?: unknown

  /** Health status before anything is installed. */
  healthBefore?: number
}

const HEALTH = {
  protocol: 1,
  server: 'comfyui',
  server_version: '0.45.2',
  implementation: 'unplatform-ai-provider-node',
  implementation_version: '0.2.0',
  auth_required: false,
  lan_allowed: false,
  max_upload_bytes: 1,
  upload_quota_bytes: 1,
  instance_id: '94feeda6-6eb4-43bc-8e43-46a9fbc5467e',
  max_running: 1,
}

/** Null drops the connection. */
type FakeAnswer = [number, unknown] | null

let server: Server | null = null

function countOf(calls: readonly string[], path: string): number {
  return calls.filter((item) => {
    return item === path
  }).length
}

/** Our pack answers 404 before the install and introduces itself afterwards. */
function healthOf(options: FakeOptions) {
  return {
    before: options.healthBefore ?? 404,
    after: options.healthAfter ?? 200,
    health: options.health ?? HEALTH,
  }
}

function taskStatus({ outcome }: FakeOptions) {
  return { status_str: outcome?.state ?? 'success', messages: [outcome?.message ?? ''] }
}

/** A ComfyUI with Manager, as measured with Manager 4.7 on ComfyUI 0.45.2. */
async function fakeComfy(options: FakeOptions): Promise<{ baseUrl: string; calls: string[] }> {
  const { hasManager = true, isBusy = false } = options
  const { before, after, health } = healthOf(options)
  const calls: string[] = []
  let isRestarted = false

  const answers: Record<string, () => FakeAnswer> = {
    '/system_stats': () => {
      return [200, {}]
    },
    '/upai/api/v1/health': () => {
      return [isRestarted ? after : before, health]
    },
    '/queue': () => {
      return [200, { queue_running: isBusy ? [1] : [], queue_pending: [] }]
    },
  }

  let drops = options.startFailures ?? 0
  let outages = options.historyFailures ?? 0
  let hasTask = false
  let isStarted = false

  if (hasManager) {
    const status = taskStatus(options)

    answers['/v2/manager/version'] = () => {
      return [200, {}]
    }

    answers['/v2/manager/queue/task'] = () => {
      hasTask = true

      return [200, {}]
    }

    answers['/v2/manager/queue/start'] = () => {
      if (drops > 0) {
        drops -= 1
        hasTask = options.isQueueLost !== true

        return null
      }

      isStarted = hasTask

      return [200, {}]
    }

    answers['/v2/manager/queue/status'] = () => {
      return [
        200,
        {
          is_processing: false,
          in_progress_count: 0,
          pending_count: Number(hasTask && !isStarted),
        },
      ]
    }

    answers['/v2/manager/queue/history'] = () => {
      if (outages > 0) {
        outages -= 1

        return [503, {}]
      }

      return [200, { history: isStarted ? { status } : {} }]
    }
  }

  server = createServer((request, response) => {
    const path = request.url?.split('?')[0] ?? ''

    calls.push(path)

    // ComfyUI replaces its process on restart, so the caller never gets an answer.
    if (path === '/v2/manager/reboot') {
      isRestarted = true
      request.socket.destroy()

      return
    }

    const answer = path in answers ? answers[path]?.() : ([404, {}] satisfies FakeAnswer)

    if (isNil(answer)) {
      request.socket.destroy()

      return
    }

    const [code, body] = answer

    response.writeHead(code, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  })

  await new Promise<void>((resolve) => {
    server?.listen(0, '127.0.0.1', resolve)
  })

  const { port } = server.address() as AddressInfo

  return { baseUrl: `http://127.0.0.1:${String(port)}`, calls }
}

afterEach(() => {
  server?.closeAllConnections()
  server?.close()
  server = null
})

describe('installPack', () => {
  it('installs, restarts and waits until the pack answers', async () => {
    const { baseUrl } = await fakeComfy({})

    await expect(installPack({ baseUrl })).resolves.toMatchObject({
      status: 'ready',
      command: null,
    })
  })

  it('shows the command when Manager refuses a flagged pack', async () => {
    const message =
      'This action is not allowed by the current security configuration. See the terminal for details.'

    const { baseUrl, calls } = await fakeComfy({ outcome: { state: 'error', message } })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({
      status: 'refused',
      command: PACK_COMMAND,
    })

    expect(calls).not.toContain('/v2/manager/reboot')
  })

  it('never restarts ComfyUI while it works', async () => {
    const { baseUrl, calls } = await fakeComfy({ isBusy: true })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'restart' })
    expect(calls).not.toContain('/v2/manager/reboot')
  })

  it('says when LAN access is still off after the install', async () => {
    const { baseUrl } = await fakeComfy({ healthAfter: 403 })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'lan-off' })
  })

  it('shows the command without Manager, and asks to start ComfyUI when nothing answers', async () => {
    const { baseUrl } = await fakeComfy({ hasManager: false })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({
      status: 'no-manager',
      command: PACK_COMMAND,
    })

    await expect(installPack({ baseUrl: 'http://127.0.0.1:9' })).resolves.toMatchObject({
      status: 'offline',
    })
  })

  it('shares one install between two clicks', async () => {
    const { baseUrl, calls } = await fakeComfy({})

    const results = await Promise.all([installPack({ baseUrl }), installPack({ baseUrl })])

    expect(
      results.map((result) => {
        return result.status
      }),
    ).toEqual(['ready', 'ready'])

    expect(
      calls.filter((path) => {
        return path === '/v2/manager/queue/task'
      }),
    ).toHaveLength(1)
  })
})

describe('installPack, unusual answers', () => {
  it('picks its own task up again when the start call failed', async () => {
    const { baseUrl, calls } = await fakeComfy({ startFailures: 1 })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'working' })
    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'ready' })
    expect(countOf(calls, '/v2/manager/queue/task')).toBe(1)
  })

  it('never queues twice while the history cannot be read', async () => {
    const { baseUrl, calls } = await fakeComfy({ startFailures: 1, historyFailures: 2 })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'working' })
    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'ready' })
    expect(countOf(calls, '/v2/manager/queue/task')).toBe(1)
  })

  it('queues again only when Manager lost the task', async () => {
    const { baseUrl, calls } = await fakeComfy({ startFailures: 1, isQueueLost: true })

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'working' })
    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status: 'ready' })
    expect(countOf(calls, '/v2/manager/queue/task')).toBe(2)
  })

  it.each([
    ['an empty 200', { health: {}, healthBefore: 200 }, 'incompatible'],
    [
      'another server',
      { health: { ...HEALTH, implementation: 'x' }, healthBefore: 200 },
      'incompatible',
    ],
    [
      'an old pack',
      { health: { ...HEALTH, implementation_version: '0.1.9' }, healthBefore: 200 },
      'outdated',
    ],
    ['a server error', { healthBefore: 500 }, 'unknown'],
    ['a missing token', { healthBefore: 401 }, 'token'],
  ])('installs nothing over %s', async (_, options, status) => {
    const { baseUrl, calls } = await fakeComfy(options)

    await expect(installPack({ baseUrl })).resolves.toMatchObject({ status })
    expect(calls).not.toContain('/v2/manager/queue/task')
  })

  it('compares versions by number, and calls an unreadable one older', () => {
    expect(isVersionAtLeast('0.2.0', '0.2.1')).toBe(false)
    expect(isVersionAtLeast('0.2.1', '0.2.1')).toBe(true)
    expect(isVersionAtLeast('0.10.0', '0.2.1')).toBe(true)
    expect(isVersionAtLeast('dev', '0.2.1')).toBe(false)
  })
})
