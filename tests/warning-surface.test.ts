import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const CSS = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8')

describe('warning surface tokens', () => {
  it('declares an amber glass fill and a visible rim in the theme', () => {
    expect(CSS).toContain('--color-warning-surface:')
    expect(CSS).toContain('--color-warning-line:')
  })

  it('gives Linux a solid warning fill', () => {
    const linux = CSS.slice(CSS.indexOf(":root[data-os='linux'] {"))

    expect(linux).toContain('--color-warning-surface:')
  })

  it('tints the shared glass with the warning fill', () => {
    expect(CSS).toContain('--glass-warning-tint: var(--color-warning-surface)')
    expect(CSS).toContain('var(--glass-warning-tint, var(--glass-tint))')
  })
})
