import { describe, expect, it } from 'vitest'

import {
  comparePinnedToAssets,
  fetchReleaseAssets,
  releaseRefFromArchives,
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

async function okFetch(): Promise<Response> {
  return new Response(JSON.stringify({ assets: [asset()] }), { status: 200 })
}

async function notFoundFetch(): Promise<Response> {
  return new Response('not found', { status: 404 })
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
