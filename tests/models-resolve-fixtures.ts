import { createHash } from 'node:crypto'

export const HUB_URL = 'https://huggingface.co'
export const REPO = 'test/repo'
export const COMMIT = 'a'.repeat(40)
export const REVISION = COMMIT.slice(0, 7)
export const COMMIT_URL = `${HUB_URL}/api/models/${REPO}/revision/main`
export const TREE_URL = `${HUB_URL}/api/models/${REPO}/tree/${COMMIT}?recursive=1`

interface SourceFile {
  path: string
  url: string | null
  bytes: number | null
  sha256: string | null
}

interface Source {
  id: string
  role: string
  tier: string
  minFreeMemoryMb: number
  resolved: boolean
  repo: string
  commit: string | null
  revision: string | null
  files: SourceFile[]
  license: { id: string; url: string }
}

interface TreeLfsEntry {
  oid: string
  size: number
}

interface TreeEntry {
  type: string
  path: string
  size: number
  lfs?: TreeLfsEntry
}

export interface Route {
  json?: unknown
  body?: Buffer
}

interface FakeFetch {
  fetcher: typeof fetch
  seen: string[]
}

interface DownloadParams {
  url: string
  target: string
  fetcher: typeof fetch
}

interface DownloadResult {
  bytes: number
  sha256: string
}

interface WriteParams {
  sources: Source[]
  file: string | null
}

export function makeSource(files: string[]): Source {
  return {
    id: 'demo',
    role: 'upscale',
    tier: 'fast',
    minFreeMemoryMb: 2048,
    resolved: false,
    repo: REPO,
    commit: null,
    revision: null,
    files: files.map((file) => {
      return { path: file, url: null, bytes: null, sha256: null }
    }),
    license: { id: 'MIT', url: 'https://example.com/LICENSE' },
  }
}

export function makeSourceWithoutFiles(): Omit<Source, 'files'> {
  return {
    id: 'nofiles',
    role: 'depth',
    tier: 'fast',
    minFreeMemoryMb: 2048,
    resolved: false,
    repo: 'owner/depth-anything-3-onnx',
    commit: null,
    revision: null,
    license: { id: 'MIT', url: 'https://example.com/LICENSE' },
  }
}

function requestUrl(input: RequestInfo | URL): string {
  if (input instanceof URL) {
    return input.toString()
  }

  if (input instanceof Request) {
    return input.url
  }

  return input
}

export function fakeFetch(routes: Map<string, Route>): FakeFetch {
  const seen: string[] = []

  const fetcher: typeof fetch = async (input) => {
    const url = requestUrl(input)
    const route = routes.get(url)

    seen.push(url)

    if (route === undefined) {
      return new Response('not found', { status: 404 })
    }

    if (route.body !== undefined) {
      return new Response(new Uint8Array(route.body), { status: 200 })
    }

    return new Response(JSON.stringify(route.json), { status: 200 })
  }

  return { fetcher, seen }
}

export function treeRoute(entries: TreeEntry[]): Route {
  return { json: entries }
}

export function fileRoute(path: string, size: number): Route {
  return { json: [{ type: 'file', path, size }] }
}

export function lfsRoute(path: string, oid: string, bytes: number, lfsBytes = bytes): Route {
  return { json: [{ type: 'file', path, size: bytes, lfs: { oid, size: lfsBytes } }] }
}

export function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

function makeDownload(fetcher: typeof fetch) {
  return async (params: DownloadParams): Promise<DownloadResult> => {
    const response = await fetcher(params.url)
    const body = Buffer.from(await response.arrayBuffer())

    return { bytes: body.byteLength, sha256: sha256Of(body) }
  }
}

export function countedDownload(params: { fetcher: typeof fetch }) {
  const underlying = makeDownload(params.fetcher)
  const counter = { calls: 0 }

  const download = async (downloadParams: DownloadParams): Promise<DownloadResult> => {
    counter.calls += 1

    return underlying(downloadParams)
  }

  return { download, counter }
}

export function makeOptions(fake: FakeFetch) {
  const lines: string[] = []
  const removed: string[] = []
  const written: Source[][] = []

  const options = {
    sources: [] as Source[],
    fetcher: fake.fetcher,
    download: makeDownload(fake.fetcher),
    tempPath: () => {
      return '/tmp/fake-model.onnx'
    },
    remove: async (file: string) => {
      removed.push(file)
    },
    writeSources: async (params: WriteParams) => {
      written.push(params.sources)
    },
    log: (line: string) => {
      lines.push(line)
    },
  }

  return { options, lines, removed, written }
}
