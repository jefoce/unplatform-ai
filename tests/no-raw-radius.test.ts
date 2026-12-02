import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC_DIR = path.join(process.cwd(), 'src')
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx'])
const BANNED = /rounded-(?:sm|md|lg|xl|2xl|3xl)\b/
const ARBITRARY = /rounded-\[([^\]]+)\]/g
const ALLOWED_ARBITRARY = ['inherit']

/**
 * Source files under `src`, recursively.
 */
function sourceFiles(): string[] {
  return fs.readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' }).filter((file) => {
    return SOURCE_EXTENSIONS.has(path.extname(file))
  })
}

function hasBannedRadius(line: string): boolean {
  if (BANNED.test(line)) {
    return true
  }

  for (const match of line.matchAll(ARBITRARY)) {
    const value = match[1] ?? ''

    if (ALLOWED_ARBITRARY.includes(value)) {
      continue
    }

    if (value.startsWith('calc(var(--radius-') || value.startsWith('var(--radius-')) {
      continue
    }

    return true
  }

  return false
}

describe('raw radius', () => {
  it('uses radius tokens or concentric values', () => {
    const offenders = sourceFiles().filter((file) => {
      const lines = fs.readFileSync(path.join(SRC_DIR, file), 'utf8').split('\n')

      return lines.some(hasBannedRadius)
    })

    expect(offenders).toEqual([])
  })
})
