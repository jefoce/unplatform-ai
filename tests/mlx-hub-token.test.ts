import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchHubModel, fetchWeightHeader } from '@/server/mlx/hub'
import { downloadError } from '@/server/mlx/model-file'

const FILE_HOST = 'https://us.aws.cdn.hf.co/file'

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return 'hf_test'
    },
  }
})

function authOf(init: RequestInit | undefined): string | null {
  return new Headers(init?.headers).get('authorization')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('hugging face token', () => {
  it('goes to Hugging Face and not to the file host', async () => {
    const seen = new Map<string, string | null>()

    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      seen.set(new URL(url).hostname, authOf(init))

      if (url === FILE_HOST) {
        return Promise.resolve(new Response('', { status: 416 }))
      }

      return Promise.resolve(new Response(null, { status: 302, headers: { location: FILE_HOST } }))
    })

    await fetchWeightHeader({ repoId: 'a/b', revision: 'main', path: 'x.safetensors' })

    expect(seen.get('huggingface.co')).toBe('Bearer hf_test')
    expect(seen.get('us.aws.cdn.hf.co')).toBeNull()
  })

  it('refuses a redirect to another host', async () => {
    vi.stubGlobal('fetch', () => {
      const headers = { location: 'https://evil.example/x' }

      return Promise.resolve(new Response(null, { status: 302, headers }))
    })

    await expect(
      fetchWeightHeader({ repoId: 'a/b', revision: 'main', path: 'x.safetensors' }),
    ).rejects.toThrow('does not allow')
  })

  it('says so when the token is not valid', async () => {
    vi.stubGlobal('fetch', () => {
      return Promise.resolve(new Response('', { status: 401 }))
    })

    await expect(fetchHubModel({ repoId: 'a/b', revision: 'main' })).rejects.toThrow('token')
  })

  it('tells a missing account from missing access', () => {
    expect(downloadError('a/b', 401)).toContain('Connect it in Settings')
    expect(downloadError('a/b', 403)).toContain('Agree to the terms')
  })
})
