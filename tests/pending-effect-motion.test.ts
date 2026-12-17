import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const CSS_PATH = path.join(process.cwd(), 'src/app/globals.css')

function statusSection(): string {
  const css = fs.readFileSync(CSS_PATH, 'utf8')
  const start = css.indexOf('/* status:start */')
  const end = css.indexOf('/* status:end */')

  expect(start).toBeGreaterThanOrEqual(0)
  expect(end).toBeGreaterThan(start)

  return css.slice(start, end)
}

function keyframesBlocks(css: string): Map<string, string> {
  const blocks = new Map<string, string>()
  const pattern = /@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\n\}/g

  for (const match of css.matchAll(pattern)) {
    blocks.set(String(match[1]), String(match[2]))
  }

  return blocks
}

function animatedProperties(block: string): string[] {
  return [...block.matchAll(/^\s*([a-z-]+)\s*:/gm)].map((match) => {
    return String(match[1])
  })
}

describe('pending effect motion', () => {
  const css = statusSection()

  it('animates only transform and opacity in pending and grace keyframes', () => {
    const blocks = keyframesBlocks(css)

    expect(blocks.has('pending-breathe')).toBe(true)
    expect(blocks.has('pending-ring-spin')).toBe(true)
    expect(blocks.has('grace-fade')).toBe(true)

    for (const [name, block] of blocks) {
      expect(name.startsWith('pending-') || name === 'grace-fade').toBe(true)

      for (const property of animatedProperties(block)) {
        expect(['transform', 'opacity']).toContain(property)
      }
    }
  })

  it('never paints pending layers with blur, filters or shadows', () => {
    expect(css).not.toMatch(/\b(?:filter|backdrop-filter|box-shadow)\s*:/)
    expect(css).not.toMatch(/\bblur\(/)
    expect(css).toContain('will-change: transform, opacity')
  })
})
