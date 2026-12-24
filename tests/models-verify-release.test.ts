import { describe, expect, it } from 'vitest'

import {
  comparePinnedToAssets,
  fetchReleaseAssets,
  mlxEnginePin,
  releaseRefFromArchives,
  releaseRefsFromArchives,
  verifyPins,
} from '../scripts/models/verify-release.mjs'

const SHA = 'a'.repeat(64)
const NAME = 'gfpgan-1-4-e3fd467.tar.zst'

function pin(overrides = {}) {
  return {
    id: 'gfpgan-1-4',
    archiveUrl: `https://github.com/jefoce/unplatform-ai/releases/download/models-v1/${NAME}`,
    archiveBytes: 314_702_475,
    archiveSha256: SHA,
    ...overrides,
  }
}

function asset(overrides = {}) {
  return {
    name: NAME,
    size: 314_702_475,
    digest: `sha256:${SHA}`,
    ...overrides,
  }
}

const ENGINE_NAME = 'onnxruntime-linux-x64-gpu_cuda12-1.31.1.tgz'
const ENGINE_SHA = '57cd51f677eca19a269cdba31b0c16c15d73a8feea41f170aa8b750447ab1f70'
const ENGINE_URL = `https://github.com/microsoft/onnxruntime/releases/download/v1.31.1/${ENGINE_NAME}`
const ENGINE_BYTES = 450_233_079

function enginePin(overrides = {}) {
  return {
    id: 'onnxruntime-cuda',
    archiveUrl: ENGINE_URL,
    archiveBytes: ENGINE_BYTES,
    archiveSha256: ENGINE_SHA,
    ...overrides,
  }
}

function engineAsset(overrides = {}) {
  return {
    name: ENGINE_NAME,
    size: ENGINE_BYTES,
    digest: `sha256:${ENGINE_SHA}`,
    ...overrides,
  }
}

async function okFetch(): Promise<Response> {
  return new Response(JSON.stringify({ assets: [asset()] }), { status: 200 })
}

async function notFoundFetch(): Promise<Response> {
  return new Response('not found', { status: 404 })
}

const engineMismatchFetch: typeof fetch = async () => {
  return new Response(
    JSON.stringify({ assets: [engineAsset({ digest: `sha256:${'c'.repeat(64)}` })] }),
    { status: 200 },
  )
}

function mixedFetch(urls: string[]): typeof fetch {
  return async (input) => {
    const url = input instanceof Request ? input.url : String(input)

    urls.push(url)

    if (url.includes('/repos/microsoft/onnxruntime/')) {
      return new Response(JSON.stringify({ assets: [engineAsset()] }), { status: 200 })
    }

    if (url.includes('/repos/jefoce/unplatform-ai/')) {
      return new Response(JSON.stringify({ assets: [asset()] }), { status: 200 })
    }

    return new Response('not found', { status: 404 })
  }
}

describe('models:verify-release', () => {
  it('passes when every pinned archive matches its asset', () => {
    expect(comparePinnedToAssets([pin()], [asset()])).toEqual({ isOk: true, lines: [] })
  })

  it('reports a pack the release does not publish', () => {
    const result = comparePinnedToAssets([pin()], [])

    expect(result.isOk).toBe(false)
    expect(result.lines[0]).toContain('is not published')
  })

  it('reports a byte count that differs from the pin', () => {
    const result = comparePinnedToAssets([pin()], [asset({ size: 1 })])

    expect(result.isOk).toBe(false)
    expect(result.lines[0]).toContain('has 1 bytes, pinned 314702475')
  })

  it('reports a sha256 that differs from the pin', () => {
    const result = comparePinnedToAssets([pin()], [asset({ digest: `sha256:${'b'.repeat(64)}` })])

    expect(result.isOk).toBe(false)
    expect(result.lines[0]).toContain('sha256')
  })

  it('reads owner, repo and tag from the pinned archive URL', () => {
    expect(releaseRefFromArchives([pin()])).toEqual({
      owner: 'jefoce',
      repo: 'unplatform-ai',
      tag: 'models-v1',
    })
  })

  it('reads the asset list from the fixture release', async () => {
    const assets = await fetchReleaseAssets({
      ref: releaseRefFromArchives([pin()]),
      fetchImpl: okFetch,
    })

    expect(assets).toEqual([asset()])
  })

  it('fails when the release list cannot be read', async () => {
    await expect(
      fetchReleaseAssets({ ref: releaseRefFromArchives([pin()]), fetchImpl: notFoundFetch }),
    ).rejects.toThrow('GitHub answered 404')
  })
})

describe('engine packs in models:verify-release', () => {
  it('reads the ONNX Runtime release ref from the engine archive URL', () => {
    expect(releaseRefFromArchives([enginePin()])).toEqual({
      owner: 'microsoft',
      repo: 'onnxruntime',
      tag: 'v1.31.1',
    })
  })

  it('groups pins by unique release ref', () => {
    expect(releaseRefsFromArchives([pin(), enginePin(), enginePin()])).toEqual([
      { owner: 'jefoce', repo: 'unplatform-ai', tag: 'models-v1' },
      { owner: 'microsoft', repo: 'onnxruntime', tag: 'v1.31.1' },
    ])
  })

  it('passes when the engine asset matches', () => {
    expect(comparePinnedToAssets([enginePin()], [engineAsset()])).toEqual({
      isOk: true,
      lines: [],
    })
  })

  it('reports engine size, sha and missing asset problems', () => {
    expect(comparePinnedToAssets([enginePin()], []).lines[0]).toContain('is not published')

    expect(comparePinnedToAssets([enginePin()], [engineAsset({ size: 1 })]).lines[0]).toContain(
      `has 1 bytes, pinned ${String(ENGINE_BYTES)}`,
    )

    expect(
      comparePinnedToAssets([enginePin()], [engineAsset({ digest: `sha256:${'b'.repeat(64)}` })])
        .lines[0],
    ).toContain('sha256')
  })

  it('verifies model and engine packs across their own releases', async () => {
    const urls: string[] = []

    const result = await verifyPins([pin(), enginePin()], mixedFetch(urls))

    expect(result).toEqual({ isOk: true, lines: [] })
    expect(urls).toHaveLength(2)
    expect(urls[0]).toContain('/repos/jefoce/unplatform-ai/releases/tags/models-v1')
    expect(urls[1]).toContain('/repos/microsoft/onnxruntime/releases/tags/v1.31.1')
  })

  it('reports an engine asset mismatch from its own release', async () => {
    const result = await verifyPins([enginePin()], engineMismatchFetch)

    expect(result.isOk).toBe(false)
    expect(result.lines[0]).toContain('onnxruntime-cuda')
  })

  it('stops a release whose MLX engine cannot be downloaded', () => {
    const release = { version: '0.1.0', archiveUrl: null, archiveBytes: 1, archiveSha256: SHA }

    expect(() => {
      return mlxEnginePin(release)
    }).toThrow('no release link')

    const root = 'https://github.com/jefoce/unplatform-ai-mlx/releases/download'
    const file = 'unplatform-ai-mlx-0.1.0-macos-arm64.tar.gz'
    const archiveUrl = `${root}/v0.1.0/${file}`

    expect(mlxEnginePin({ ...release, archiveUrl })).toMatchObject({ id: 'mlx-engine', archiveUrl })

    for (const wrong of [
      `${root}/v0.1.0/extra/${file}`,
      `${root}/v0.2.0/${file}`,
      archiveUrl.replace('https', 'http'),
      archiveUrl.replace('jefoce', 'other'),
    ]) {
      expect(() => {
        return mlxEnginePin({ ...release, archiveUrl: wrong })
      }).toThrow('expected')
    }
  })

  it('refuses a link with a folder GitHub does not have', () => {
    const { archiveUrl } = pin()

    expect(() => {
      return releaseRefsFromArchives([{ archiveUrl: archiveUrl.replace(NAME, `extra/${NAME}`) }])
    }).toThrow('Cannot read the release')
  })
})
