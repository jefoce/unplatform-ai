import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const GLOBALS = path.join(process.cwd(), 'src/app/globals.css')
const TOKEN = /--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g

interface Rgb {
  r: number
  g: number
  b: number
  a: number
}

interface SurfacePair {
  name: string
  foreground: string
  background: string
  minimum: number
}

/**
 * Parses a hex color into 0..1 channels.
 */
function parseHex(hex: string): Rgb {
  let value = hex.slice(1)

  if (value.length === 3) {
    value = value
      .split('')
      .map((part) => {
        return part + part
      })
      .join('')
  }

  const r = Number.parseInt(value.slice(0, 2), 16) / 255
  const g = Number.parseInt(value.slice(2, 4), 16) / 255
  const b = Number.parseInt(value.slice(4, 6), 16) / 255
  const a = value.length === 8 ? Number.parseInt(value.slice(6, 8), 16) / 255 : 1

  return { r, g, b, a }
}

/**
 * Paints a translucent color over a background.
 */
function composite(color: Rgb, background: Rgb): Rgb {
  return {
    r: color.a * color.r + (1 - color.a) * background.r,
    g: color.a * color.g + (1 - color.a) * background.g,
    b: color.a * color.b + (1 - color.a) * background.b,
    a: 1,
  }
}

function channel(value: number): number {
  if (value <= 0.03928) {
    return value / 12.92
  }

  return ((value + 0.055) / 1.055) ** 2.4
}

/**
 * WCAG 2.1 relative luminance.
 */
function luminance(color: Rgb): number {
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

function contrast(one: Rgb, other: Rgb): number {
  const bright = Math.max(luminance(one), luminance(other))
  const dark = Math.min(luminance(one), luminance(other))

  return (bright + 0.05) / (dark + 0.05)
}

/**
 * Reads the first value of every color token.
 */
function readTokens(): Map<string, string> {
  const css = fs.readFileSync(GLOBALS, 'utf8')
  const tokens = new Map<string, string>()

  for (const match of css.matchAll(TOKEN)) {
    const [, name, value] = match

    if (name !== undefined && value !== undefined && !tokens.has(name)) {
      tokens.set(name, value)
    }
  }

  return tokens
}

const tokens = readTokens()

function color(name: string): Rgb {
  const value = tokens.get(name)

  if (value === undefined) {
    throw new Error(`Missing color token --color-${name}`)
  }

  return parseHex(value)
}

function on(foreground: string, background: string): number {
  return contrast(color(foreground), color(background))
}

function overGlass(foreground: string, glass: string): number {
  const page = color('page')

  return contrast(color(foreground), composite(color(glass), page))
}

describe('neutral contrast', () => {
  it('keeps foreground text at 7:1 on every surface', () => {
    const surfaces = [
      'page',
      'page-2',
      'surface',
      'surface-2',
      'glass',
      'glass-light',
      'glass-menu',
      'toast',
      'disabled-surface',
    ]

    for (const surface of surfaces) {
      expect(on('fg', surface), `${surface} fg`).toBeGreaterThanOrEqual(7)
    }
  })

  it.each([
    { name: 'fg-2 on surface-2', foreground: 'fg-2', background: 'surface-2', minimum: 4.5 },
    { name: 'fg-2 on glass over page', foreground: 'fg-2', background: 'glass', minimum: 4.5 },
    { name: 'fg-3 on surface', foreground: 'fg-3', background: 'surface', minimum: 3 },
    { name: 'fg-3 on surface-2', foreground: 'fg-3', background: 'surface-2', minimum: 3 },
    {
      name: 'fg-3 on disabled-surface',
      foreground: 'fg-3',
      background: 'disabled-surface',
      minimum: 3,
    },
  ] satisfies SurfacePair[])('$name reaches $minimum:1', (pair) => {
    const ratio =
      pair.background === 'glass'
        ? overGlass(pair.foreground, pair.background)
        : on(pair.foreground, pair.background)

    expect(ratio).toBeGreaterThanOrEqual(pair.minimum)
  })

  it('keeps accent text readable on its fill', () => {
    expect(on('on-accent', 'accent')).toBeGreaterThanOrEqual(4.5)
    expect(on('accent', 'page')).toBeGreaterThanOrEqual(4.5)
    expect(on('accent', 'surface')).toBeGreaterThanOrEqual(4.5)
  })
})
