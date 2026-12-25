import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOTS = ['src', 'tests', 'scripts', 'eslint-rules']
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])
const BUDGET = 86
// Built in parts so this file does not count itself.
const DIRECTIVE_PATTERN = new RegExp('\\beslint' + '-disable(?:-next-line|-line)?\\b', 'gu')

interface DirectiveCount {
  file: string
  count: number
}

function codeFiles(root: string): string[] {
  if (!fs.existsSync(root)) {
    return []
  }

  return fs
    .readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => {
      return CODE_EXTENSIONS.has(path.extname(file))
    })
    .map((file) => {
      return path.join(root, file)
    })
}

function directiveCounts(): DirectiveCount[] {
  return ROOTS.flatMap((root) => {
    return codeFiles(path.join(process.cwd(), root))
  }).flatMap((file) => {
    const matches = fs.readFileSync(file, 'utf8').match(DIRECTIVE_PATTERN)

    if (matches === null) {
      return []
    }

    return [
      {
        file: path.relative(process.cwd(), file).split(path.sep).join('/'),
        count: matches.length,
      },
    ]
  })
}

describe('lint budget', () => {
  it('keeps inline disable directives within the budget', () => {
    const counts = directiveCounts()

    const total = counts.reduce((sum, entry) => {
      return sum + entry.count
    }, 0)

    expect(total, `inline disable directives: ${total} of ${BUDGET}`).toBeLessThanOrEqual(BUDGET)
  })
})
