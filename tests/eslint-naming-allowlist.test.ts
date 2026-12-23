import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { isNamingAllowed, NAMING_ALLOWLIST } from '../eslint-rules/naming-allowlist.mjs'
import { file } from './helpers/docs-tables'

interface AllowlistEntry {
  file: string
  reason: string
}

const ALLOWLIST: Record<string, AllowlistEntry[]> = NAMING_ALLOWLIST

const BASELINE: Record<string, string[]> = {
  pascalcaseComponent: [],
  useFileHook: [],
}

describe('naming allowlist', () => {
  it('only shrinks from the baseline', () => {
    for (const [rule, entries] of Object.entries(ALLOWLIST)) {
      expect(Object.hasOwn(BASELINE, rule), rule).toBe(true)

      for (const entry of entries) {
        expect(BASELINE[rule] ?? [], `${rule}: ${entry.file}`).toContain(entry.file)
      }
    }
  })

  it('only names existing files', () => {
    for (const entries of Object.values(ALLOWLIST)) {
      for (const entry of entries) {
        expect(fs.existsSync(file(entry.file)), entry.file).toBe(true)
      }
    }
  })

  it('matches absolute and relative filenames', () => {
    const entry = 'src/features/history/actions/use-card-actions.tsx'

    expect(isNamingAllowed('useFileHook', entry)).toBe(false)
    expect(isNamingAllowed('useFileHook', `/repo/${entry}`)).toBe(false)
    expect(isNamingAllowed('pascalcaseComponent', 'src/ui/Button.tsx')).toBe(false)
  })
})
