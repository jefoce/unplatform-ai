import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { BRAND_ICON_KEYS, brandIconDataUri } from '../src/core/brand-icons'
import { BRAND_KEYS, type BrandKey, brandOf } from '../src/core/brands'
import { VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { IMAGE_PRESETS } from '../src/core/presets/image'

const ICON_DIR = path.join(process.cwd(), 'public', 'brand-icons')
const FILE_MAX_BYTES = 4 * 1024
const TOTAL_MAX_BYTES = 30 * 1024

interface PresetBrand {
  id: string
  brand: BrandKey | null
}

function openRouterPresets(): PresetBrand[] {
  const all = [
    ...VIDEO_PRESETS.map((preset) => {
      return { id: preset.id, family: preset.family, title: preset.title, preset }
    }),
    ...IMAGE_PRESETS.map((preset) => {
      return { id: preset.id, family: preset.family, title: preset.title, preset }
    }),
  ]

  return all
    .filter((item) => {
      return primaryBinding(item.preset).provider === 'openrouter'
    })
    .map((item) => {
      return {
        id: item.id,
        brand: brandOf({ family: item.family, id: item.id, title: item.title })?.key ?? null,
      }
    })
}

function iconFiles(): string[] {
  if (!existsSync(ICON_DIR)) {
    return []
  }

  return readdirSync(ICON_DIR).filter((name) => {
    return name.endsWith('.svg')
  })
}

const NEUTRAL_PRESETS: readonly string[] = []
const PRESETS = openRouterPresets()
const FILES = iconFiles()

if (FILES.length === 0) {
  process.stderr.write(
    `[brand-icons] no SVG files in ${ICON_DIR}; file checks skipped. Download list is in the report.\n`,
  )
}

describe('brand map', () => {
  it('maps every OpenRouter preset to a brand or an explicit neutral', () => {
    for (const preset of PRESETS) {
      if (preset.brand === null) {
        expect(NEUTRAL_PRESETS, `${preset.id} is unmapped`).toContain(preset.id)
        continue
      }

      expect(BRAND_KEYS.includes(preset.brand), `${preset.id} brand ${preset.brand}`).toBe(true)
    }
  })

  it('keeps brand keys sorted and labels Meta', () => {
    expect([...BRAND_KEYS]).toEqual([...BRAND_KEYS].sort())

    expect(brandOf({ family: 'meta', id: 'muse-video-2', title: 'Muse Video 2' })).toEqual({
      key: 'meta',
      label: 'Meta',
    })

    expect(brandOf({ family: null, id: 'meta/muse-video-2', title: 'Muse Video 2' })).toEqual({
      key: 'meta',
      label: 'Meta',
    })

    expect(brandOf({ family: null, id: 'other/model', title: 'Muse preview' })).toEqual({
      key: 'meta',
      label: 'Meta',
    })
  })
})

describe('brand icon manifest', () => {
  it('lists exactly the SVG files in public/brand-icons', () => {
    const present = FILES.map((name) => {
      return name.replace(/\.svg$/, '')
    }).sort()

    expect([...BRAND_ICON_KEYS].sort()).toEqual(present)
  })
})

describe('brand icon data URIs', () => {
  it('ships every icon as an inline SVG data URI', () => {
    for (const key of BRAND_ICON_KEYS) {
      const uri = brandIconDataUri(key)

      expect(uri, `${key} data URI`).toMatch(/^data:image\/svg\+xml,/)

      expect(
        decodeURIComponent((uri ?? '').slice('data:image/svg+xml,'.length)),
        `${key} svg`,
      ).toContain('<svg')
    }
  })

  it('keeps every data URI within its file and the total budget', () => {
    const sizes = BRAND_ICON_KEYS.map((key) => {
      return Buffer.byteLength(brandIconDataUri(key) ?? '', 'utf8')
    })

    for (const [index, size] of sizes.entries()) {
      expect(size, `${BRAND_ICON_KEYS[index]} data URI bytes`).toBeLessThanOrEqual(FILE_MAX_BYTES)
    }

    expect(
      sizes.reduce((sum, size) => {
        return sum + size
      }, 0),
      'total data URI bytes',
    ).toBeLessThanOrEqual(TOTAL_MAX_BYTES)
  })
})

describe('brand icon coverage', () => {
  // Every brand key ships a real company mark, so no row falls back to a neutral icon.
  it('ships an icon for every brand key', () => {
    expect([...BRAND_ICON_KEYS].sort()).toEqual([...BRAND_KEYS].sort())
  })
})

describe('brand icon files', () => {
  it('has a file for every mapped brand or an explicit neutral fallback', (context) => {
    if (FILES.length === 0) {
      context.skip()

      return
    }

    const present = new Set(
      FILES.map((name) => {
        return name.replace(/\.svg$/, '')
      }),
    )

    for (const preset of PRESETS) {
      if (preset.brand === null) {
        continue
      }

      expect(present.has(preset.brand), `${preset.id} brand file ${preset.brand}.svg`).toBe(true)
    }
  })

  it('normalises every SVG to one currentColor and a square viewBox', (context) => {
    if (FILES.length === 0) {
      context.skip()

      return
    }

    for (const name of FILES) {
      const svg = readFileSync(path.join(ICON_DIR, name), 'utf8')
      const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]

      expect(viewBox, `${name} viewBox`).toBeDefined()

      const parts = (viewBox ?? '').split(/\s+/).map(Number)
      const [, , width, height] = parts

      expect(width, `${name} viewBox width`).toBeDefined()
      expect(width, `${name} square viewBox`).toBe(height)

      const colors = [...svg.matchAll(/\s(?:fill|stroke)="([^"]+)"/g)].map((match) => {
        return match[1]
      })

      const paints = colors.filter((color) => {
        return color !== 'none' && color !== undefined
      })

      expect(paints.length, `${name} paint`).toBeGreaterThan(0)
      expect(new Set(paints), `${name} single currentColor`).toEqual(new Set(['currentColor']))
    }
  })

  it('has no file outside the brand map', (context) => {
    if (FILES.length === 0) {
      context.skip()

      return
    }

    const used = new Set<string>(BRAND_KEYS)

    for (const name of FILES) {
      const key = name.replace(/\.svg$/, '')

      expect(used.has(key), `${name} is unused by the brand map`).toBe(true)
    }
  })

  it('keeps every file under budget', (context) => {
    if (FILES.length === 0) {
      context.skip()

      return
    }

    let total = 0

    for (const name of FILES) {
      const size = statSync(path.join(ICON_DIR, name)).size

      total += size

      expect(size, `${name} bytes`).toBeLessThanOrEqual(FILE_MAX_BYTES)
    }

    expect(total, 'total bytes').toBeLessThanOrEqual(TOTAL_MAX_BYTES)
  })
})
