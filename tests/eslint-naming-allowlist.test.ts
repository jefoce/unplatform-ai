import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { isNamingAllowed, NAMING_ALLOWLIST } from '../eslint-rules/naming-allowlist.mjs'
import { file } from './helpers/docs-tables'

const BASELINE: Record<string, string[]> = {
  pascalcaseComponent: ['src/features/generator/generate/ToolBarOptionChips.tsx'],
  useFileHook: [
    'src/features/history/actions/use-card-actions.tsx',
    'src/features/tools/mask/use-mask-areas-save.ts',
    'src/features/shared/use-mask-request.ts',
  ],
}

describe('naming allowlist', () => {
  it('only shrinks from the baseline', () => {
    for (const [rule, entries] of Object.entries(NAMING_ALLOWLIST)) {
      expect(Object.hasOwn(BASELINE, rule), rule).toBe(true)

      for (const entry of entries) {
        expect(BASELINE[rule] ?? [], `${rule}: ${entry.file}`).toContain(entry.file)
      }
    }
  })

  it('only names existing files', () => {
    for (const entries of Object.values(NAMING_ALLOWLIST)) {
      for (const entry of entries) {
        expect(fs.existsSync(file(entry.file)), entry.file).toBe(true)
      }
    }
  })

  it('matches absolute and relative filenames', () => {
    const entry = 'src/features/generator/generate/ToolBarOptionChips.tsx'

    expect(isNamingAllowed('pascalcaseComponent', entry)).toBe(true)
    expect(isNamingAllowed('pascalcaseComponent', `/repo/${entry}`)).toBe(true)
    expect(isNamingAllowed('pascalcaseComponent', 'src/ui/Button.tsx')).toBe(false)
  })
})
