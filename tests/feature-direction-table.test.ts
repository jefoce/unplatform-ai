import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { required } from './helpers/required'

const AGENTS = path.join(process.cwd(), 'AGENTS.md')
const FEATURES_DIR = path.join(process.cwd(), 'src', 'features')

interface DirectionRow {
  from: string
  allowed: string[]
}

const EVERY_FEATURE = '__every_feature__'

function featureNames(): string[] {
  return fs.readdirSync(FEATURES_DIR).filter((entry) => {
    return fs.statSync(path.join(FEATURES_DIR, entry)).isDirectory()
  })
}

function parseAllowed(cell: string): string[] {
  if (cell.includes('every feature')) {
    return [EVERY_FEATURE]
  }

  if (cell.includes('nothing in')) {
    return []
  }

  return [...cell.matchAll(/`([a-z-]+)`/g)].map((match) => {
    return required(match[1], 'direction name')
  })
}

function directionRows(): DirectionRow[] {
  const lines = fs.readFileSync(AGENTS, 'utf8').split('\n')
  const rows: DirectionRow[] = []

  for (const line of lines) {
    const match = line.match(/^\| `features\/([a-z-]+)`\s*\|\s*(.+?)\s*\|$/)

    if (match === null) {
      continue
    }

    rows.push({
      from: required(match[1], 'source feature'),
      allowed: parseAllowed(required(match[2], 'allowed column')),
    })
  }

  return rows
}

function featureFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return featureFiles(full)
    }

    return /\.(ts|tsx)$/.test(entry.name) ? [full] : []
  })
}

function importedFeatures(file: string): string[] {
  const source = fs.readFileSync(file, 'utf8')
  const names = new Set<string>()

  for (const match of source.matchAll(/@\/features\/([a-z-]+)/g)) {
    names.add(required(match[1], 'imported feature'))
  }

  return [...names]
}

function allowedTargets(row: DirectionRow, names: string[]): string[] {
  return row.allowed.includes(EVERY_FEATURE) ? names : row.allowed
}

function rowViolations(row: DirectionRow, allowed: string[]): string[] {
  const dir = path.join(FEATURES_DIR, row.from)

  return featureFiles(dir).flatMap((file) => {
    return importedFeatures(file)
      .filter((target) => {
        return target !== row.from && !allowed.includes(target)
      })
      .map((target) => {
        const relative = path.relative(process.cwd(), file)

        return `${relative} imports features/${target}, not allowed for features/${row.from}`
      })
  })
}

describe('feature direction table', () => {
  const names = featureNames()
  const rows = directionRows()

  it('documents a row for every feature', () => {
    const documented = rows.map((row) => {
      return row.from
    })

    for (const name of names) {
      expect(documented).toContain(name)
    }
  })

  it('allows only the imports the table lists', () => {
    const violations = rows.flatMap((row) => {
      return rowViolations(row, allowedTargets(row, names))
    })

    expect(violations).toEqual([])
  })
})
