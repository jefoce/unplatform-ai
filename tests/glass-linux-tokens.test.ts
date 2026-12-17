import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const CSS = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8')
const LINUX_BLOCK = /:root\[data-os='linux'\]\s*\{([\s\S]*?)\n\}/.exec(CSS)
const TOKEN = /--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g

function themeValue(name: string): string {
  const found = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(CSS)

  if (found === null) {
    throw new Error(`missing --color-${name}`)
  }

  return String(found[1])
}

/**
 * Linux block overrides, falling back to the theme value.
 */
function linuxValues(): Map<string, string> {
  const values = new Map<string, string>()

  if (LINUX_BLOCK !== null) {
    for (const match of String(LINUX_BLOCK[1]).matchAll(TOKEN)) {
      values.set(String(match[1]), String(match[2]))
    }
  }

  return values
}

const LINUX = linuxValues()

function linuxToken(name: string): string {
  return LINUX.get(name) ?? themeValue(name)
}

function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)

  return (((value >> 16) & 255) + ((value >> 8) & 255) + (value & 255)) / 3
}

const panel = linuxToken('solid-overlay')
const popover = linuxToken('glass-menu')
const icon = linuxToken('surface-2')
const pageTwo = linuxToken('page-2')
const pill = linuxToken('solid-pill')

describe('Linux solid scale', () => {
  it('moves the panel, menu and pill onto the 0.6.0 scale', () => {
    // Panel, popover and icon are three consecutive 0.6.0 steps.
    expect(panel).toBe(pageTwo)
    expect(popover).toBe(linuxToken('surface'))
    expect(pill).toBe(pageTwo)
  })

  it('puts the popover one step above the panel', () => {
    expect(luminance(popover)).toBeGreaterThan(luminance(panel))
  })

  it('keeps the popover under the model icon tile', () => {
    expect(luminance(popover)).toBeLessThan(luminance(icon))
  })

  it('keeps the popover above the page tier', () => {
    expect(luminance(popover)).toBeGreaterThan(luminance(pageTwo))
  })
})
