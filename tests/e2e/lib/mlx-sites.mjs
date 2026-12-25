import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

const HUB_MODEL = /^\/huggingface\.co\/api\/models\/([^/]+\/[^/]+)\/revision\/[^/]+$/
const HUB_ACCESS = /^\/huggingface\.co\/api\/models\/([^/]+\/[^/]+)\/auth-check$/
const HUB_ASK = /^\/huggingface\.co\/([^/]+\/[^/]+)\/ask-access$/
const HUB_FILE = /^\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\/(.+)$/
const CIVITAI_MODEL = /^\/civitai\.com\/api\/v1\/models\/(\d+)$/
const CIVITAI_FILE = /^\/civitai\.com\/api\/download\/models\/(\d+)$/
const ENGINE_FILE = '/github.com/engine.tar.gz'

export const ENGINE_URL = 'https://github.com/engine.tar.gz'

export function sha256Of(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** A weight file with a real safetensors header, filled up with `bytes`. */
export function weightFile(bytes, header = {}) {
  const { names = ['x.weight'], metadata = {} } = header

  const tensors = names.map((name) => {
    return [name, { dtype: 'BF16', shape: [3072, 1], data_offsets: [0, 2] }]
  })

  const json = Buffer.from(
    JSON.stringify({ __metadata__: metadata, ...Object.fromEntries(tensors) }),
  )

  const length = Buffer.alloc(8)

  length.writeBigUInt64LE(BigInt(json.length))

  return Buffer.concat([length, json, Buffer.alloc(bytes, 7)])
}

function sendJson(response, data) {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(JSON.stringify(data))
}

function sendStatus(response, status, headers = {}) {
  response.writeHead(status, headers)
  response.end()
}

async function readBody(request) {
  const chunks = []

  for await (const chunk of request) {
    chunks.push(chunk)
  }

  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Hugging Face, Civitai and the engine release on one local port.
 * A held file stops halfway until `release`, so a case can look at a download that is running.
 */
export async function startMlxSites() {
  const repos = new Map()
  const civitai = new Map()
  const requests = []
  const answers = []
  let engine = Buffer.alloc(0)
  let isHeld = false
  let waiting = []

  const release = () => {
    isHeld = false

    for (const go of waiting) {
      go()
    }

    waiting = []
  }

  const untilReleased = () => {
    return new Promise((resolve) => {
      if (isHeld) {
        waiting.push(resolve)
      } else {
        resolve()
      }
    })
  }

  const sendFile = async (request, response, bytes) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '')
    const start = Number(range?.[1] ?? 0)
    const end = range?.[2] ? Math.min(Number(range[2]) + 1, bytes.length) : bytes.length
    const part = bytes.subarray(start, end)
    const headers = { 'content-length': String(part.length) }

    if (range !== null) {
      headers['content-range'] = `bytes ${String(start)}-${String(end - 1)}/${String(bytes.length)}`
    }

    response.writeHead(range === null ? 200 : 206, headers)

    // Only whole downloads stop halfway. The check reads a small part of a file and goes on.
    if (isHeld && !range?.[2]) {
      const half = Math.floor(part.length / 2)

      response.write(part.subarray(0, half))
      await untilReleased()
      response.end(part.subarray(half))
    } else {
      response.end(part)
    }
  }

  const hubModel = (id) => {
    const repo = repos.get(id)

    return {
      id,
      sha: repo.sha,
      library_name: 'mflux',
      pipeline_tag: 'text-to-image',
      tags: ['mlx', `base_model:quantized:${repo.base}`],
      gated: repo.terms === undefined ? false : 'auto',
      cardData: { license: 'apache-2.0', ...repo.terms },
      siblings: Object.entries(repo.files).map(([name, bytes]) => {
        return { rfilename: name, size: bytes.length, lfs: { sha256: sha256Of(bytes) } }
      }),
    }
  }

  const handleHub = async (request, response, pathname) => {
    const model = HUB_MODEL.exec(pathname)?.[1]
    const access = HUB_ACCESS.exec(pathname)?.[1]
    const ask = HUB_ASK.exec(pathname)?.[1]
    const file = HUB_FILE.exec(pathname)
    const repo = repos.get(model ?? access ?? ask ?? file?.[1])

    if (repo === undefined) {
      sendStatus(response, 404)

      return
    }

    const isOpen = repo.terms === undefined || repo.hasAccess === true

    if (model !== undefined) {
      sendJson(response, hubModel(model))
    } else if (ask !== undefined) {
      answers.push(JSON.parse(await readBody(request)))
      repo.hasAccess = true
      sendStatus(response, 302, { location: `/${ask}` })
    } else if (!isOpen) {
      sendStatus(response, request.headers.authorization === undefined ? 401 : 403)
    } else if (access !== undefined) {
      sendStatus(response, 200)
    } else {
      await sendFile(request, response, repo.files[decodeURIComponent(file[2])])
    }
  }

  const route = async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    const { pathname } = url

    requests.push({ method: request.method, pathname, range: request.headers.range ?? null })

    if (pathname === ENGINE_FILE) {
      await sendFile(request, response, engine)

      return
    }

    if (pathname.startsWith('/huggingface.co/')) {
      await handleHub(request, response, pathname)

      return
    }

    const page = civitai.get(CIVITAI_MODEL.exec(pathname)?.[1])
    const version = CIVITAI_FILE.exec(pathname)?.[1]

    const owner = [...civitai.values()].find((item) => {
      return String(item.versionId) === version
    })

    if (page !== undefined) {
      sendJson(response, page.model)
    } else if (owner !== undefined) {
      await sendFile(request, response, owner.bytes)
    } else {
      sendStatus(response, 404)
    }
  }

  const server = createServer((request, response) => {
    route(request, response).catch((error) => {
      console.error('[mlx sites]', error)
      response.destroy()
    })
  })

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  return {
    origin: `http://127.0.0.1:${String(server.address().port)}`,
    requests,

    /** What the app sent to authors, one entry per request for access. */
    answers,
    release,
    hold: () => {
      isHeld = true
    },
    setEngine: (bytes) => {
      engine = bytes
    },
    addRepo: (id, repo) => {
      repos.set(id, repo)
    },

    /** One Civitai page with one LoRA file. */
    addCivitaiLora: (lora) => {
      const { id, versionId, name, baseModel, bytes } = lora

      const file = {
        id: 1,
        name: `${name}.safetensors`,
        sizeKB: bytes.length / 1024,
        type: 'Model',
        hashes: { SHA256: sha256Of(bytes).toUpperCase() },
      }

      const version = { id: versionId, name: 'v1', baseModel, files: [file] }

      const model = { id, name, type: 'LORA', modelVersions: [version] }

      civitai.set(String(id), { versionId, bytes, model })
    },
    stop: async () => {
      release()
      server.closeAllConnections()
      await new Promise((resolve) => {
        server.close(resolve)
      })
    },
  }
}
