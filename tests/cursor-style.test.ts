import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const GLOBALS = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8')

const SELECTABLE_FILES = [
  'src/features/generator/prompt/PromptField.tsx',
  'src/features/history/details/DetailsPrompt.tsx',
  'src/features/history/status/ErrorDetailsPopover.tsx',
  'src/features/history/status/FailedBody.tsx',
  'src/ui/form/Input.tsx',
]

describe('cursor', () => {
  it('keeps the default arrow on the non-selectable root', () => {
    expect(GLOBALS).toMatch(/html,\s*body\s*\{[^}]*cursor:\s*default/)
  })

  it('pairs every selectable text site with the text cursor', () => {
    for (const file of SELECTABLE_FILES) {
      const source = fs.readFileSync(path.join(ROOT, file), 'utf8')

      for (const line of source.split('\n')) {
        if (line.includes('select-text')) {
          expect(line, file).toContain('cursor-text')
        }
      }
    }
  })
})
