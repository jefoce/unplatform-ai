import { afterEach, describe, expect, it, vi } from 'vitest'

import { fakeBackend, setupInjected, until } from './helpers/secrets-access'

function keyResponse(): Response {
  return new Response(JSON.stringify({ data: { limit: 100, limit_remaining: 10 } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('secret startup order', () => {
  it('probes before any read and logs the probe then the read in dev', async () => {
    const ops: string[] = []

    const getAll = vi.fn(async () => {
      ops.push('read')

      return { OPENROUTER_API_KEY: 'key-a' }
    })

    const probe = vi.fn(async () => {
      ops.push('probe')

      return { state: 'needs-access' as const, names: [] }
    })

    const { backend } = fakeBackend({ probe, getAll })
    const secrets = await setupInjected(backend)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    const fetchMock = vi.fn(async () => {
      return keyResponse()
    })

    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('NODE_ENV', 'development')

    const secretLines = () => {
      return log.mock.calls
        .map((call) => {
          return String(call[0])
        })
        .filter((line) => {
          return line.startsWith('[unplatform-ai] secrets')
        })
    }

    const ready = secrets.secretsReady()
    const { getProviderAccount } = await import('@/server/providers/openrouter/account')
    const credits = getProviderAccount({ fresh: true })

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.secretsDecided()
    const whileOpen = await credits

    expect(whileOpen.error).toBe('OpenRouter key is not set. Open Settings.')
    expect(ops).toEqual(['probe'])
    expect(getAll).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()

    expect(secretLines()).toEqual(['[unplatform-ai] secrets probe'])

    await secrets.resolveSecretAccess('continue')
    await ready
    await getProviderAccount({ fresh: true })

    expect(ops).toEqual(['probe', 'read'])
    expect(fetchMock).toHaveBeenCalled()

    const lines = secretLines()

    const probeIndex = lines.indexOf('[unplatform-ai] secrets probe')
    const readIndex = lines.indexOf('[unplatform-ai] secrets read')

    expect(probeIndex).toBeGreaterThanOrEqual(0)
    expect(readIndex).toBeGreaterThan(probeIndex)
  })
})
