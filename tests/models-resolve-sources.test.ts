import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { resolveSources } from '../scripts/models/resolve-sources.mjs'

const HUB_URL = 'https://huggingface.co'
const REPO = 'test/repo'
const COMMIT = 'a'.repeat(40)
const REVISION = COMMIT.slice(0, 7)
const COMMIT_URL = `${HUB_URL}/api/models/${REPO}/revision/main`
const TREE_URL = `${HUB_URL}/api/models/${REPO}/tree/${COMMIT}?recursive=1`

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

interface TreeEntry {
  type: string
  path: string
  size: number
}

interface Route {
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

function makeSource(files: string[]): Source {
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

function requestUrl(input: RequestInfo | URL): string {
  if (input instanceof URL) {
    return input.toString()
  }

  if (input instanceof Request) {
    return input.url
  }

  return input
}

function fakeFetch(routes: Map<string, Route>): FakeFetch {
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

function treeRoute(entries: TreeEntry[]): Route {
  return { json: entries }
}

function fileRoute(path: string, size: number): Route {
  return { json: [{ type: 'file', path, size }] }
}

function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

function makeDownload(fetcher: typeof fetch) {
  return async (params: DownloadParams): Promise<DownloadResult> => {
    const response = await fetcher(params.url)
    const body = Buffer.from(await response.arrayBuffer())

    return { bytes: body.byteLength, sha256: sha256Of(body) }
  }
}

function makeOptions(fake: FakeFetch) {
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

describe('resolve sources', () => {
  it('fills one file with its URL, bytes and sha256', async () => {
    const body = Buffer.from('onnx')
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/model.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, fileRoute('model.onnx', body.byteLength)],
      [fileUrl, { body }],
    ])

    const fake = fakeFetch(routes)
    const { options, removed, written } = makeOptions(fake)
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, sources })

    expect(result).toEqual({ changed: ['demo'], failed: [] })
    expect(fake.seen).toContain(fileUrl)

    expect(sources[0]).toMatchObject({
      resolved: true,
      commit: COMMIT,
      revision: REVISION,
      files: [{ path: 'model.onnx', url: fileUrl, bytes: body.byteLength, sha256: sha256Of(body) }],
    })

    expect(removed).toEqual(['/tmp/fake-model.onnx'])
    expect(written).toHaveLength(1)
    expect(written[0]).toBe(sources)
  })

  it('resolves every file and reports an unlisted sibling', async () => {
    const first = Buffer.from('onnx')
    const second = Buffer.from('onnx-data')
    const firstUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/onnx/model.onnx`
    const secondUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/onnx/model.onnx_data`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [
        TREE_URL,
        treeRoute([
          { type: 'file', path: 'onnx/model.onnx', size: first.byteLength },
          { type: 'file', path: 'onnx/model.onnx_data', size: second.byteLength },
          { type: 'file', path: 'onnx/model.onnx.extra', size: 2 },
        ]),
      ],
      [firstUrl, { body: first }],
      [secondUrl, { body: second }],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const sources = [makeSource(['onnx/model.onnx', 'onnx/model.onnx_data'])]

    const result = await resolveSources({ ...options, sources })

    expect(result).toEqual({ changed: ['demo'], failed: [] })

    expect(sources[0]?.files).toEqual([
      { path: 'onnx/model.onnx', url: firstUrl, bytes: first.byteLength, sha256: sha256Of(first) },
      {
        path: 'onnx/model.onnx_data',
        url: secondUrl,
        bytes: second.byteLength,
        sha256: sha256Of(second),
      },
    ])

    expect(lines).toContain('[resolve] demo extra sibling onnx/model.onnx.extra 2')
  })
})

describe('resolve source failures', () => {
  it('fails when the downloaded bytes disagree with the tree', async () => {
    const body = Buffer.from('onnx')
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/model.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, fileRoute('model.onnx', body.byteLength + 1)],
      [fileUrl, { body }],
    ])

    const fake = fakeFetch(routes)
    const { options, lines, written } = makeOptions(fake)
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, sources })

    expect(result).toEqual({ changed: [], failed: ['demo'] })
    expect(lines).toContain('[resolve] demo FAILED model.onnx has 4 bytes, tree lists 5')
    expect(sources[0]?.resolved).toBe(false)
    expect(written).toHaveLength(0)
  })

  it('fails on a path that the tree does not list', async () => {
    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, fileRoute('other.onnx', 4)],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, sources })

    expect(result).toEqual({ changed: [], failed: ['demo'] })
    expect(lines).toContain('[resolve] demo FAILED unknown path model.onnx')
  })

  it('skips an entry that is already resolved', async () => {
    const fake = fakeFetch(new Map())
    const { options, written } = makeOptions(fake)
    const source = makeSource(['model.onnx'])

    source.resolved = true

    const result = await resolveSources({ ...options, sources: [source] })

    expect(result).toEqual({ changed: [], failed: [] })
    expect(fake.seen).toEqual([])
    expect(written).toHaveLength(0)
  })
})
