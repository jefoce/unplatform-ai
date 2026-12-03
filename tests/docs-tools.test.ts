import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { TOOL_CATALOG } from '../src/core/tools/tool-catalog'

const DOC = fs.readFileSync('docs/user/TOOLS.md', 'utf8')

const HEADINGS = DOC.split('\n')
  .filter((line) => {
    return line.startsWith('## ')
  })
  .map((line) => {
    return line.slice(3).trim()
  })

describe('tool guide headings', () => {
  it('has a heading for every tool catalog kind', () => {
    for (const [kind, entry] of Object.entries(TOOL_CATALOG)) {
      const hasHeading = HEADINGS.some((heading) => {
        return heading.startsWith(entry.label)
      })

      expect(hasHeading, `${kind} needs a "${entry.label}" heading`).toBe(true)
    }
  })
})
