import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { TOOL_CATALOG } from '../src/core/tools/tool-catalog'
import { sectionLines } from './helpers/docs-tables'

const DOC = fs.readFileSync('docs/user/TOOLS.md', 'utf8')
const README = fs.readFileSync('README.md', 'utf8')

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

describe('README tools list', () => {
  it('has one line for every tool catalog kind', () => {
    const lines = sectionLines(README, 'Tools')

    for (const [kind, entry] of Object.entries(TOOL_CATALOG)) {
      const hasLine = lines.some((line) => {
        return line.trim().startsWith(`- **${entry.label}**`)
      })

      expect(hasLine, `${kind} needs a "${entry.label}" line`).toBe(true)
    }
  })
})
