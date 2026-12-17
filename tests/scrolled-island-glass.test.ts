import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const CSS = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8').replaceAll(
  /\s+/g,
  ' ',
)

const SELECTOR =
  "[data-island][data-scrolled='true'] .glass-control:not([data-island] .glass-control .glass-control)"

function scrolledIslandRule(): string {
  const start = CSS.indexOf(SELECTOR)

  return CSS.slice(start, CSS.indexOf('}', start))
}

describe('scrolled island glass', () => {
  it('gives the outer island controls a glass fill once the feed scrolls', () => {
    expect(CSS).toContain(SELECTOR)
    expect(scrolledIslandRule()).toContain('linear-gradient(var(--glass-tint), var(--glass-tint))')
  })

  it('blurs the feed behind the controls through the glass filter', () => {
    const rule = scrolledIslandRule()

    expect(rule).toContain('backdrop-filter: var(--glass-filter)')
    expect(rule).toContain('-webkit-backdrop-filter: var(--glass-filter)')
  })
})
