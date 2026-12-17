import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

const MAX_FIELDS = 12

/**
 * Interfaces that were already over the limit and are owned by another change.
 */
const ALLOWED = new Set([
  'SecretSectionProps',
  'MaskCanvasProps',
  'MaskToolbarProps',
  'PromptFieldProps',
  'UploadsGridProps',
  'FolderGridProps',
  'FolderGridTileProps',
  'FeedSectionProps',
  'SelectionToolbarProps',
])

const FIELD_LINE = /^ {2}[A-Za-z_][\w]*\??:/

interface PropsFieldCount {
  name: string
  file: string
  count: number
}

function sourceFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []

  for (const entry of entries) {
    const path = join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...sourceFiles(path))

      continue
    }

    if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      files.push(path)
    }
  }

  return files
}

function bodyOf(source: string, start: number): string {
  let depth = 1
  let index = start

  while (index < source.length) {
    const char = source[index]

    if (char === '{') {
      depth += 1
    }

    if (char === '}') {
      depth -= 1
    }

    if (depth === 0) {
      return source.slice(start, index)
    }

    index += 1
  }

  return ''
}

function countPropsFields(file: string): PropsFieldCount[] {
  const source = readFileSync(file, 'utf8')
  const pattern = /interface\s+(\w+Props)\s*\{/g
  const counts: PropsFieldCount[] = []
  let match = pattern.exec(source)

  while (match !== null) {
    const body = bodyOf(source, match.index + match[0].length)

    const count = body.split('\n').filter((line) => {
      return FIELD_LINE.test(line)
    }).length

    counts.push({ name: match[1] ?? '', file, count })
    match = pattern.exec(source)
  }

  return counts
}

describe('props interfaces', () => {
  it('keeps every Props interface at or under 12 fields', () => {
    const files = sourceFiles(join(process.cwd(), 'src', 'features'))

    const over = files.flatMap(countPropsFields).filter((entry) => {
      return entry.count > MAX_FIELDS && !ALLOWED.has(entry.name)
    })

    expect(over).toEqual([])
  })
})
