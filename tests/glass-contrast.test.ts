import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

interface Rgb {
  r: number
  g: number
  b: number
}

interface Rgba extends Rgb {
  a: number
}

interface Level {
  name: string
  token: string
}

interface Backdrop {
  name: string
  color: Rgb
}

const CSS = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8')

const DARK_BACKDROP: Backdrop = { name: 'dark UI surface', color: parse(token('color-page')) }
const LIGHT_SURFACE: Rgb = { r: 255, g: 255, b: 255 }
const BUSY_PHOTO: Rgb = { r: 128, g: 128, b: 128 } // mean of the busy photo fixture

const LEVELS: Level[] = [
  { name: 'Light', token: 'color-glass-light' },
  { name: 'Full', token: 'color-glass' },
]

const BACKDROPS: Backdrop[] = [
  DARK_BACKDROP,
  { name: 'light UI surface', color: LIGHT_SURFACE },
  { name: 'busy photo', color: BUSY_PHOTO },
]

function token(name: string): string {
  const match = CSS.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6,8})`))

  if (match?.[1] === undefined) {
    throw new Error(`Missing token --${name} in globals.css`)
  }

  return match[1]
}

function parse(hex: string): Rgba {
  const value = hex.slice(1)

  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
    a: value.length === 8 ? Number.parseInt(value.slice(6, 8), 16) / 255 : 1,
  }
}

/**
 * Browser alpha compositing in sRGB space.
 * These are the values the user actually sees.
 */
function over(top: Rgba, bottom: Rgb): Rgb {
  return {
    r: Math.round(top.a * top.r + (1 - top.a) * bottom.r),
    g: Math.round(top.a * top.g + (1 - top.a) * bottom.g),
    b: Math.round(top.a * top.b + (1 - top.a) * bottom.b),
  }
}

function linear(channel: number): number {
  const value = channel / 255

  if (value <= 0.04045) {
    return value / 12.92
  }

  return ((value + 0.055) / 1.055) ** 2.4
}

/**
 * WCAG 2 relative luminance of an sRGB color.
 */
function luminance(color: Rgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b)
}

/**
 * WCAG contrast ratio.
 * Always the lighter color over the darker one.
 */
function ratio(first: Rgb, second: Rgb): number {
  const a = luminance(first)
  const b = luminance(second)
  const lighter = Math.max(a, b)
  const darker = Math.min(a, b)

  return (lighter + 0.05) / (darker + 0.05)
}

function surfaceFor(level: Level, backdrop: Backdrop): Rgb {
  return over(parse(token(level.token)), backdrop.color)
}

describe('glass tint opacity', () => {
  it('keeps the Light tint at 72% and the Full tint at 80%', () => {
    expect(parse(token('color-glass-light')).a).toBeCloseTo(0.72, 2)
    expect(parse(token('color-glass')).a).toBeCloseTo(0.8, 2)
  })
})

describe('glass text contrast', () => {
  for (const level of LEVELS) {
    for (const backdrop of BACKDROPS) {
      it(`${level.name} over ${backdrop.name} keeps body text at 4.5:1`, () => {
        const contrast = ratio(parse(token('color-fg')), surfaceFor(level, backdrop))

        expect(contrast).toBeGreaterThanOrEqual(4.5)
      })
    }

    // Secondary text sits on the control tier over app surfaces, never over a photo.
    it(`${level.name} over the dark UI surface keeps secondary text at 4.5:1`, () => {
      const surface = surfaceFor(level, DARK_BACKDROP)
      const contrast = ratio(parse(token('color-fg-2')), surface)

      expect(contrast).toBeGreaterThanOrEqual(4.5)
    })
  }
})
