import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { file, ROOT } from './helpers/docs-tables'
import { required } from './helpers/required'

const DOCS = path.join(ROOT, 'docs')

describe('documentation text', () => {
  it('keeps the affiliation disclaimer', () => {
    const readme = fs.readFileSync(file('README.md'), 'utf8').replaceAll(/\s+/g, ' ')

    expect(readme).toContain('Not affiliated with any commercial AI video platform.')
  })

  it('has no broken relative links', () => {
    const files = [
      'README.md',
      ...fs
        .readdirSync(DOCS)
        .filter((name) => {
          return name.endsWith('.md')
        })
        .map((name) => {
          return path.join('docs', name)
        }),
      ...fs.readdirSync(path.join(DOCS, 'user')).map((name) => {
        return path.join('docs', 'user', name)
      }),
    ]

    for (const rel of files) {
      const source = fs.readFileSync(file(rel), 'utf8')

      for (const match of source.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)) {
        const target = required(match[1], 'link target')

        if (/^(https?:|mailto:|#)/.test(target)) {
          continue
        }

        const clean = target.split(/[#?]/)[0] ?? ''

        if (clean === '') {
          continue
        }

        const resolved = path.resolve(path.dirname(file(rel)), clean)

        expect(fs.existsSync(resolved), `${rel} -> ${target}`).toBe(true)
      }
    }
  })
})
