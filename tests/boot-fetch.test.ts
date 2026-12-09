import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { SWR_DEDUPE_MS } from '@/core/constants'
import {
  CREDITS_KEY,
  MODELS_KEY,
  SECRETS_KEY,
  SYSTEM_CAPABILITIES_KEY,
  TOOLS_AVAILABLE_PREFIX,
} from '@/lib/api/swr-keys'
import { SWR_DEFAULTS } from '@/lib/swr-config'

const SRC = path.join(process.cwd(), 'src')

function listSource(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return listSource(target)
    }

    return /\.(ts|tsx)$/.test(entry.name) ? [target] : []
  })
}

describe('boot fetch keys', () => {
  it('uses one absolute URL per boot endpoint', () => {
    expect(MODELS_KEY).toBe('/api/models')
    expect(SECRETS_KEY).toBe('/api/settings/secrets')
    expect(CREDITS_KEY).toBe('/api/credits')
    expect(TOOLS_AVAILABLE_PREFIX).toBe('/api/tools/available')
    expect(SYSTEM_CAPABILITIES_KEY).toBe('/api/system/capabilities')
  })

  it('keeps the system capabilities key in one module', () => {
    const offenders = listSource(SRC).filter((file) => {
      return (
        path.basename(file) !== 'swr-keys.ts' &&
        /['"]system-capabilities['"]/.test(fs.readFileSync(file, 'utf8'))
      )
    })

    expect(offenders).toEqual([])
  })
})

describe('SWR dedupe', () => {
  it('spreads one network call across a cold boot', () => {
    expect(SWR_DEFAULTS.dedupingInterval).toBe(SWR_DEDUPE_MS)
    expect(SWR_DEFAULTS.dedupingInterval).toBeGreaterThanOrEqual(5_000)
  })
})
