import { afterEach, describe, expect, it, vi } from 'vitest'

import { assertMockOnly } from '@/server/providers/real-provider-guard'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('assertMockOnly', () => {
  it('blocks a real provider while the mock flag is set', () => {
    vi.stubEnv('OPENROUTER_MOCK', '1')

    expect(() => {
      assertMockOnly({ url: 'https://openrouter.ai/api/v1/videos', provider: 'OpenRouter' })
    }).toThrow('Blocked a real OpenRouter request')
  })

  it('blocks a real provider during e2e', () => {
    vi.stubEnv('E2E', '1')

    expect(() => {
      assertMockOnly({ url: 'https://openrouter.ai/api/v1/models', provider: 'OpenRouter' })
    }).toThrow('Blocked a real OpenRouter request')
  })

  it('allows a loopback endpoint in a mock run', () => {
    vi.stubEnv('OPENROUTER_MOCK', '1')

    expect(() => {
      assertMockOnly({ url: 'http://127.0.0.1:8188/prompt', provider: 'custom endpoint' })
    }).not.toThrow()
  })

  it('allows the reserved test hosts in a mock run', () => {
    vi.stubEnv('E2E', '1')

    for (const url of [
      'http://mock.invalid/upai',
      'http://node.test/upai',
      'https://example.com/x',
    ]) {
      expect(() => {
        assertMockOnly({ url, provider: 'custom endpoint' })
      }).not.toThrow()
    }
  })

  it('still blocks a real host that only looks like a test host', () => {
    vi.stubEnv('E2E', '1')

    expect(() => {
      assertMockOnly({ url: 'https://api.comfyprovider.dev/v1', provider: 'custom endpoint' })
    }).toThrow('Blocked a real custom endpoint request')
  })

  it('allows a real provider without a mock run', () => {
    vi.stubEnv('OPENROUTER_MOCK', '')
    vi.stubEnv('E2E', '')

    expect(() => {
      assertMockOnly({ url: 'https://openrouter.ai/api/v1/models', provider: 'OpenRouter' })
    }).not.toThrow()
  })
})
