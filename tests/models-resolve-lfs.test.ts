import { describe, expect, it } from 'vitest'

import { resolveSources } from '../scripts/models/resolve-sources.mjs'
import {
  COMMIT,
  COMMIT_URL,
  countedDownload,
  fakeFetch,
  fileRoute,
  HUB_URL,
  lfsRoute,
  makeOptions,
  makeSource,
  REPO,
  REVISION,
  type Route,
  sha256Of,
  TREE_URL,
  treeRoute,
} from './models-resolve-fixtures'

describe('resolve lfs files', () => {
  it('takes the hash from an lfs tree entry without downloading', async () => {
    const oid = 'b'.repeat(64)
    const bytes = 1234
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/model.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, lfsRoute('model.onnx', oid, bytes)],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const { download, counter } = countedDownload({ fetcher: fake.fetcher })
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, download, sources })

    expect(result).toEqual({ changed: ['demo'], failed: [] })
    expect(counter.calls).toBe(0)
    expect(fake.seen).not.toContain(fileUrl)
    expect(sources[0]?.files).toEqual([{ path: 'model.onnx', url: fileUrl, bytes, sha256: oid }])
    expect(lines).toContain(`[resolve] demo model.onnx lfs ${bytes} ${oid.slice(0, 8)}...`)
  })

  it('downloads a non-lfs file exactly once', async () => {
    const body = Buffer.from('onnx')
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/model.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, fileRoute('model.onnx', body.byteLength)],
      [fileUrl, { body }],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const { download, counter } = countedDownload({ fetcher: fake.fetcher })
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, download, sources })

    expect(result).toEqual({ changed: ['demo'], failed: [] })
    expect(counter.calls).toBe(1)

    expect(lines).toContain(
      `[resolve] demo model.onnx downloaded ${body.byteLength} ${sha256Of(body).slice(0, 8)}...`,
    )
  })

  it('fails when the lfs size disagrees with the tree', async () => {
    const oid = 'c'.repeat(64)

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, lfsRoute('model.onnx', oid, 5, 4)],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const { download, counter } = countedDownload({ fetcher: fake.fetcher })
    const sources = [makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, download, sources })

    expect(result).toEqual({ changed: [], failed: ['demo'] })
    expect(counter.calls).toBe(0)
    expect(lines).toContain('[resolve] demo FAILED model.onnx has lfs size 4, tree lists 5')
    expect(sources[0]?.resolved).toBe(false)
  })
})

describe('resolve lfs dry run', () => {
  it('uses lfs for one file and downloads the other without fetching', async () => {
    const oid = 'd'.repeat(64)
    const bytes = 2048
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/plain.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [
        TREE_URL,
        treeRoute([
          { type: 'file', path: 'model.onnx', size: bytes, lfs: { oid, size: bytes } },
          { type: 'file', path: 'plain.onnx', size: 10 },
        ]),
      ],
      [fileUrl, { body: Buffer.from('ten bytes!') }],
    ])

    const fake = fakeFetch(routes)
    const { options, lines } = makeOptions(fake)
    const { download, counter } = countedDownload({ fetcher: fake.fetcher })
    const sources = [makeSource(['model.onnx', 'plain.onnx'])]

    const result = await resolveSources({ ...options, download, isDryRun: true, sources })

    expect(result).toEqual({ changed: [], failed: [] })
    expect(counter.calls).toBe(0)
    expect(fake.seen).not.toContain(fileUrl)

    expect(lines).toContain(
      `[resolve] demo would use lfs model.onnx ${bytes} ${oid.slice(0, 8)}...`,
    )

    expect(lines).toContain('[resolve] demo would download plain.onnx 10 bytes')
    expect(lines).toContain(`[resolve] demo would set ${REPO}@${REVISION}`)
  })
})
