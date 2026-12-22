import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import type { SecretName } from '@/core/secret-names'

import { fakeBackend, setupInjected, until } from './helpers/secrets-access'

const READ_PATHS = [
  'src/app/api/remote/status/route.ts',
  'src/server/catalog/model-catalog-static.ts',
  'src/server/catalog/model-catalog-custom.ts',
  'src/server/providers/openrouter/account.ts',
  'src/server/services/endpoint-overview.ts',
  'src/server/services/endpoint-tokens.ts',
  'src/server/providers/custom/http.ts',
  'src/server/providers/custom/health.ts',
]

function deferredRead() {
  const holder: { resolve: (values: Partial<Record<SecretName, string>>) => void } = {
    resolve: () => {},
  }

  const read = new Promise<Partial<Record<SecretName, string>>>((resolve) => {
    holder.resolve = resolve
  })

  const release = () => {
    holder.resolve({ OPENROUTER_API_KEY: 'stored-key' })
  }

  return { read, release }
}

async function openPrompt() {
  const deferred = deferredRead()

  const { backend } = fakeBackend({
    probe: async () => {
      return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
    },
    getAll: async () => {
      return deferred.read
    },
  })

  const secrets = await setupInjected(backend)
  const catalog = await import('@/server/catalog/model-catalog')
  const { registerImageProvider } = await import('@/server/providers/registry')
  const { createOpenRouterImageProvider } = await import('@/server/providers/openrouter/images')
  const { registerOpenRouterPricing } = await import('@/server/providers/openrouter/pricing')

  registerImageProvider('openrouter', createOpenRouterImageProvider)
  registerOpenRouterPricing()
  catalog.registerModelCatalogSecretsListener()
  const ready = secrets.secretsReady()

  await until(() => {
    return secrets.secretStatus().prompt?.kind === 'explain'
  })

  return { deferred, secrets, ready, catalog }
}

describe('keychain read routes', () => {
  it('keeps the read paths on the non-waiting keychain access helper', async () => {
    for (const file of READ_PATHS) {
      const source = await fs.readFile(path.join(process.cwd(), file), 'utf8')

      expect(source, file).toContain('secretsReadyForRead')
      expect(source, file).not.toMatch(/await secretsReady\(\)/)
    }
  })

  it('answers reads with no keys while the prompt is open and clears caches after it resolves', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }),
    )

    const { deferred, secrets, ready, catalog } = await openPrompt()

    await expect(
      Promise.race([
        secrets.secretsReadyForRead().then(() => {
          return 'read'
        }),
        new Promise((resolve) => {
          setTimeout(() => {
            resolve('timed out')
          }, 200)
        }),
      ]),
    ).resolves.toBe('read')

    const before = await catalog.getModelCatalog()

    const entryBefore = before.entries.find((entry) => {
      return entry.presetId === 'wan-3.0'
    })

    expect(entryBefore?.status).toBe('no_provider')

    await secrets.resolveSecretAccess('continue')
    expect(secrets.secretStatus().isReading).toBe(true)

    deferred.release()
    await ready

    expect(secrets.secretStatus().loaded).toBe(true)

    const after = await catalog.getModelCatalog()

    const entryAfter = after.entries.find((entry) => {
      return entry.presetId === 'wan-3.0'
    })

    expect(entryAfter?.provider).toBe('openrouter')
  })

  it('returns access acceptance before the interactive read finishes', async () => {
    const { deferred, secrets, ready } = await openPrompt()

    await secrets.resolveSecretAccess('continue')
    expect(secrets.secretStatus().isReading).toBe(true)
    expect(secrets.secretStatus().loaded).toBe(false)

    deferred.release()
    await ready
    expect(secrets.secretStatus().loaded).toBe(true)
  })
})
