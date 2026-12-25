import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const CSS_PATH = path.join(process.cwd(), 'src/app/globals.css')
const NO_PREFERENCE_MEDIA = '@media (prefers-reduced-motion: no-preference)'

function fullCss(): string {
  return fs.readFileSync(CSS_PATH, 'utf8')
}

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

function mediaBlockEnd(css: string, start: number): number {
  const open = css.indexOf('{', start)

  if (open < 0) {
    throw new Error('The reduced-motion media query has no block')
  }

  let depth = 0

  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') {
      depth += 1
    }

    if (css[index] === '}') {
      depth -= 1

      if (depth === 0) {
        return index + 1
      }
    }
  }

  throw new Error('The reduced-motion media query is not closed')
}

function withoutNoPreferenceMotion(css: string): string {
  let result = css
  let start = result.indexOf(NO_PREFERENCE_MEDIA)

  while (start >= 0) {
    result = `${result.slice(0, start)}${result.slice(mediaBlockEnd(result, start))}`
    start = result.indexOf(NO_PREFERENCE_MEDIA)
  }

  return result
}

function animationValues(css: string): string[] {
  return [...css.matchAll(/animation(?:-[a-z-]+)?\s*:\s*([^;}]+)/g)]
    .map((match) => {
      return String(match[1]).trim()
    })
    .filter((value) => {
      return value !== '' && !/^none\b/.test(value)
    })
}

function ruleBody(css: string, pattern: RegExp): string {
  const match = pattern.exec(css)

  if (match === null) {
    throw new Error(`Missing CSS rule matching ${String(pattern)}`)
  }

  return String(match[1])
}

function maxGlowScale(css: string): number {
  const block = keyframesBlocks(css).get('pending-breathe')

  if (block === undefined) {
    throw new Error('Missing pending-breathe keyframes')
  }

  const scales = [...block.matchAll(/scale\(([\d.]+)\)/g)].map((match) => {
    return Number(match[1])
  })

  expect(scales.length).toBeGreaterThan(0)

  return Math.max(...scales)
}

function sourceOf(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8')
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

  it('never paints pending layers with masks, filters, shadows or CSS gradients', () => {
    expect(css).not.toMatch(/\b(?:-webkit-)?mask(?:-image|-composite)?\s*:/)
    expect(css).not.toMatch(/\b(?:-webkit-)?(?:filter|backdrop-filter)\s*:/)
    expect(css).not.toMatch(/\bbox-shadow\s*:/)
    expect(css).not.toMatch(/\bblur\(/)
    expect(css).not.toMatch(/\b(?:repeating-)?(?:linear|radial|conic)-gradient\(/)
    expect(css).toContain('will-change: transform, opacity')
  })

  it('lets baked layer images fill their animated layer', () => {
    for (const utility of ['pending-glow', 'pending-ring', 'pending-halo']) {
      const body = ruleBody(css, new RegExp(`@utility ${utility}\\s*\\{([^}]+)\\}`))

      expect(body).toMatch(/background-position\s*:\s*center\s*;/)
      expect(body).toMatch(/background-repeat\s*:\s*no-repeat\s*;/)
      expect(body).toMatch(/background-size\s*:\s*100% 100%\s*;/)
    }
  })

  it('keeps every animation rule behind prefers-reduced-motion no-preference', () => {
    const remaining = withoutNoPreferenceMotion(fullCss())

    expect(animationValues(remaining)).toEqual([])
  })

  it('animates only transform and opacity in every keyframe block but the accent ring', () => {
    for (const [name, block] of keyframesBlocks(fullCss())) {
      if (name === 'accent-ring-spin') {
        continue
      }

      for (const property of animatedProperties(block)) {
        expect(['transform', 'opacity']).toContain(property)
      }
    }
  })

  it('repaints the accent ring only while the button is hovered', () => {
    const css = fullCss()
    const block = keyframesBlocks(css).get('accent-ring-spin') ?? ''

    // The rim is a mask, so a transform would turn the cut-out along with the light.
    expect(animatedProperties(block)).toEqual(['--ring-angle'])
    expect(ruleBody(css, /\.accent-surface:enabled\s*\{([^}]+)\}/)).toContain('paused')
    expect(css.match(/animation-play-state\s*:\s*running/g)).toHaveLength(1)
    expect(ruleBody(css, /\.accent-surface:enabled:hover\s*\{([^}]+)\}/)).toContain('running')
  })

  it('keeps the glow layer inside its card at the largest scale', () => {
    const glowRule = ruleBody(css, /@utility pending-glow\s*\{([^}]+)\}/)
    const insetMatch = /\binset\s*:\s*([\d.]+)%/.exec(glowRule)

    expect(insetMatch).not.toBeNull()

    const inset = Number(insetMatch?.[1] ?? Number.NaN)
    const largestScale = maxGlowScale(css)

    expect(inset).toBeGreaterThan(0)
    expect(largestScale).toBeGreaterThan(1)
    expect(largestScale * (1 - (2 * inset) / 100)).toBeLessThanOrEqual(1)
  })

  it('uses the reduced-motion gated transform spin for waiting indicators', () => {
    for (const file of ['src/ui/Spinner.tsx', 'src/ui/ProgressRing.tsx']) {
      const source = sourceOf(file)

      expect(source).not.toContain('animate-spin')
      expect(source).toContain('ui-spin')
    }

    expect(sourceOf('src/features/history/status/StatusPill.tsx')).toContain('ui-spin-slow')
    expect(fullCss()).toContain('.ui-spin')
    expect(keyframesBlocks(fullCss()).has('ui-spin')).toBe(true)
  })

  it('never animates progress stroke dashes or layout width', () => {
    expect(sourceOf('src/ui/ProgressRing.tsx')).not.toContain('transition-[stroke-dasharray]')
    expect(sourceOf('src/ui/ProgressBar.tsx')).not.toContain('transition-[width]')

    const overlaySource = sourceOf('src/features/history/status/StatusOverlay.tsx')

    expect(overlaySource).not.toContain('transition-[width]')
  })
})
