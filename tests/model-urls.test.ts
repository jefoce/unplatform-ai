import { describe, expect, it } from 'vitest'

import { assertModelRedirectUrl, assertModelUrl } from '@/server/models/urls'

const RELEASE_URL = 'https://github.com/owner/repo/releases/download/models-v1/realesr-x4v3.tar.gz'

const ASSET_URL =
  'https://release-assets.githubusercontent.com/github-production-release-asset/1/realesr-x4v3.tar.gz?X-Amz-Algorithm=AWS4'

const OBJECT_URL =
  'https://objects.githubusercontent.com/github-production-release-asset/1/realesr-x4v3.tar.gz?X-Amz-Algorithm=AWS4'

describe('model download hosts', () => {
  it('accepts the GitHub release url', () => {
    expect(() => {
      assertModelUrl(RELEASE_URL)
    }).not.toThrow()
  })

  it('accepts the modern release asset host after a redirect', () => {
    expect(() => {
      assertModelRedirectUrl(ASSET_URL)
    }).not.toThrow()
  })

  it('accepts the legacy object host after a redirect', () => {
    expect(() => {
      assertModelRedirectUrl(OBJECT_URL)
    }).not.toThrow()
  })

  it('rejects an unknown redirect host with the host message', () => {
    expect(() => {
      assertModelRedirectUrl('https://example.com/model.tar.gz')
    }).toThrow('Model redirect left an allowed download host')
  })

  it('rejects a non-HTTPS redirect', () => {
    expect(() => {
      assertModelRedirectUrl('http://release-assets.githubusercontent.com/model.tar.gz')
    }).toThrow('Model redirect left an allowed download host')
  })

  it('rejects an invalid url', () => {
    expect(() => {
      assertModelRedirectUrl('not a url')
    }).toThrow('Model URL is invalid')
  })
})
