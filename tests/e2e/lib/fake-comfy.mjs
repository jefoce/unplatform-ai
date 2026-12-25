import { createServer } from 'node:http'

const PACK_ID = 'unplatform-ai-provider-node'

function packHealth(version) {
  return {
    protocol: 1,
    server: 'comfyui',
    server_version: '0.45.2',
    implementation: PACK_ID,
    implementation_version: version,
    auth_required: false,
    lan_allowed: false,
    max_upload_bytes: 1_000_000,
    upload_quota_bytes: 1_000_000,
    instance_id: 'e2e00000-0000-4000-8000-000000000001',
    max_running: 1,
  }
}

async function readJson(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/**
 * A ComfyUI with Manager and without the node pack, on one local port.
 * The pack answers only after Manager installed it and ComfyUI restarted.
 */
export async function startFakeComfy(options = {}) {
  const { isRefusing = false } = options
  const tasks = []
  let isStarted = false
  let restarts = 0

  const packAnswer = (body) => {
    return restarts > 0 ? [200, body] : [404, {}]
  }

  const answers = {
    '/system_stats': () => {
      return [200, {}]
    },
    '/queue': () => {
      return [200, { queue_running: [], queue_pending: [] }]
    },
    '/v2/manager/version': () => {
      return [200, {}]
    },
    '/v2/manager/queue/task': async (request) => {
      tasks.push(await readJson(request))

      return [isRefusing ? 403 : 200, {}]
    },
    '/v2/manager/queue/start': () => {
      isStarted = true

      return [200, {}]
    },
    '/v2/manager/queue/history': () => {
      const status = { status_str: 'success', messages: [] }

      return [200, { history: isStarted ? { status } : {} }]
    },
    '/upai/api/v1/health': () => {
      return packAnswer(packHealth(tasks.at(-1)?.params.version))
    },
    '/upai/api/v1/videos/models': () => {
      return packAnswer({ data: [] })
    },
    '/upai/api/v1/images/models': () => {
      return packAnswer({ data: [] })
    },
  }

  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1')

    // ComfyUI replaces its process on restart, so the caller never gets an answer.
    if (pathname === '/v2/manager/reboot') {
      restarts += 1
      request.socket.destroy()

      return
    }

    const [status, body] = (await answers[pathname]?.(request)) ?? [404, {}]

    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  })

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  return {
    baseUrl: `http://127.0.0.1:${String(server.address().port)}`,
    tasks,
    restarts: () => {
      return restarts
    },
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
