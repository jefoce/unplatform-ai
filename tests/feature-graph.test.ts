import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { tableRows } from './helpers/docs-tables'
import { required } from './helpers/required'

interface GraphRow {
  from: string[]
  mayImport: string[]
}

interface GraphFile {
  rows: GraphRow[]
}

interface Rule {
  name: string
  from?: { path?: string }
  to?: { path?: string }
}

interface CruiserConfig {
  forbidden: Rule[]
}

interface FeatureRow {
  feature: string
  mayImport: string[]
}

const AGENTS = path.join(process.cwd(), 'AGENTS.md')
const GRAPH = path.join(process.cwd(), 'docs', 'feature-graph.json')
const require = createRequire(import.meta.url)

const config = require('../.dependency-cruiser.cjs') as CruiserConfig

const EVERY_FEATURE = 'every feature'

function tokens(cell: string): string[] {
  if (cell.includes('nothing in')) {
    return []
  }

  if (cell.includes(EVERY_FEATURE)) {
    return [EVERY_FEATURE]
  }

  return cell
    .split(',')
    .map((token) => {
      return token.trim()
    })
    .filter((token) => {
      return token !== ''
    })
}

function agentsRows(): GraphRow[] {
  return tableRows(fs.readFileSync(AGENTS, 'utf8'), 'Modules').map((cells) => {
    return {
      from: tokens(required(cells[0], 'from cell')),
      mayImport: tokens(required(cells[1], 'mayImport cell')),
    }
  })
}

function graphRows(): GraphRow[] {
  const graph = JSON.parse(fs.readFileSync(GRAPH, 'utf8')) as GraphFile

  return graph.rows
}

function featureRows(rows: GraphRow[]): FeatureRow[] {
  return rows.flatMap((row) => {
    const from = row.from.length === 1 ? row.from[0] : null
    const match = from?.match(/^features\/([a-z-]+)$/)

    if (match?.[1] === undefined) {
      return []
    }

    return [{ feature: required(match[1], 'feature name'), mayImport: row.mayImport }]
  })
}

function expectedPattern(row: FeatureRow): string {
  if (row.mayImport.includes(EVERY_FEATURE)) {
    return ''
  }

  const allowed = [row.feature, ...row.mayImport].join('|')

  return `^src/features/(?!(${allowed})/)`
}

describe('feature graph table', () => {
  it('matches the AGENTS.md feature direction table row for row', () => {
    expect(graphRows()).toEqual(agentsRows())
  })

  it('gives every feature folder one row', () => {
    const folders = fs
      .readdirSync(path.join(process.cwd(), 'src/features'), { withFileTypes: true })
      .filter((entry) => {
        return entry.isDirectory()
      })
      .map((entry) => {
        return entry.name
      })

    const declared = featureRows(graphRows()).map((row) => {
      return row.feature
    })

    expect([...declared].sort()).toEqual([...folders].sort())
  })

  it('has no pair of features that import each other, directly or through others', () => {
    const allowed = new Map(
      featureRows(graphRows()).map((row) => {
        return [row.feature, row.mayImport] as const
      }),
    )

    const reaches = (from: string, target: string, seen = new Set<string>()): boolean => {
      return (allowed.get(from) ?? []).some((next) => {
        if (next === target) {
          return true
        }

        if (seen.has(next)) {
          return false
        }

        seen.add(next)

        return reaches(next, target, seen)
      })
    }

    const cyclic = [...allowed.keys()].filter((feature) => {
      return reaches(feature, feature)
    })

    expect(cyclic).toEqual([])
  })

  it('forbids generator from importing image-generator', () => {
    const rows = featureRows(graphRows())

    const generator = rows.find((row) => {
      return row.feature === 'generator'
    })

    const imageGenerator = rows.find((row) => {
      return row.feature === 'image-generator'
    })

    expect(generator?.mayImport).not.toContain('image-generator')
    expect(imageGenerator?.mayImport).toContain('generator')
  })

  it('generates one dependency rule per feature except studio', () => {
    const rows = featureRows(graphRows())

    expect(rows.length).toBeGreaterThan(0)

    for (const row of rows) {
      const rule = config.forbidden.find((item) => {
        return item.name === `${row.feature}-direction`
      })

      const pattern = expectedPattern(row)

      if (pattern === '') {
        expect(rule, `${row.feature} allows every feature`).toBeUndefined()
        continue
      }

      expect(rule, `missing ${row.feature}-direction rule`).toBeDefined()

      expect(rule?.from?.path, `${row.feature}-direction from`).toBe(
        `^src/features/${row.feature}/`,
      )

      expect(rule?.to?.path, `${row.feature}-direction to`).toBe(pattern)
    }
  })
})
