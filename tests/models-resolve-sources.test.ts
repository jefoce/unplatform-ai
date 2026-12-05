import { describe, expect, it } from 'vitest'

import { resolveSources } from '../scripts/models/resolve-sources.mjs'
import {
  COMMIT,
  COMMIT_URL,
  fakeFetch,
  fileRoute,
  HUB_URL,
  makeOptions,
  makeSource,
  makeSourceWithoutFiles,
  REPO,
  REVISION,
  type Route,
  sha256Of,
  TREE_URL,
  treeRoute,
} from './models-resolve-fixtures'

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

describe('resolve sources without files', () => {
  const NO_FILES_LINE =
    '[resolve] nofiles no files pinned. Run: node scripts/models/package-models.mjs --discover depth-anything-3 and add files[].path to sources.json'

  it('reports the missing files and keeps resolving the other entries', async () => {
    const body = Buffer.from('onnx')
    const fileUrl = `${HUB_URL}/${REPO}/resolve/${COMMIT}/model.onnx`

    const routes = new Map<string, Route>([
      [COMMIT_URL, { json: { sha: COMMIT } }],
      [TREE_URL, fileRoute('model.onnx', body.byteLength)],
      [fileUrl, { body }],
    ])

    const fake = fakeFetch(routes)
    const { options, lines, written } = makeOptions(fake)
    const sources = [makeSourceWithoutFiles(), makeSource(['model.onnx'])]

    const result = await resolveSources({ ...options, sources })

    expect(result).toEqual({ changed: ['demo'], failed: ['nofiles'] })
    expect(lines).toContain(NO_FILES_LINE)
    expect(sources[1]).toMatchObject({ resolved: true })
    expect(written).toHaveLength(1)
  })

  it('reports the count on a dry run without a hard failure', async () => {
    const fake = fakeFetch(new Map())
    const { options, lines } = makeOptions(fake)
    const sources = [makeSourceWithoutFiles()]

    const result = await resolveSources({ ...options, isDryRun: true, sources })

    expect(result).toEqual({ changed: [], failed: [] })
    expect(lines).toContain(NO_FILES_LINE)
    expect(lines).toContain('[resolve] 1 source(s) have no files pinned')
  })
})
