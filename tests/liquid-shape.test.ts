import { describe, expect, it } from 'vitest'

import { shapePaths } from '@/features/image-generator/liquid-shape'

const BASE = {
  panelWidth: 848,
  panelHeight: 56,
  buttonLeft: 700,
  buttonRight: 848,
  buttonBottom: 94,
  panelRadius: 8,
  buttonRadius: 12,
  inset: 1,
}

describe('liquid rim geometry', () => {
  it('wraps the button in one rim inset from every measured side', () => {
    const paths = shapePaths(BASE)
    const right = paths.bounds.left + paths.bounds.width
    const bottom = paths.bounds.top + paths.bounds.height

    expect(paths.bounds.left).toBe(-BASE.inset)
    expect(paths.bounds.top).toBe(-BASE.inset)
    expect(right - BASE.buttonRight).toBe(BASE.inset)
    expect(bottom - BASE.buttonBottom).toBe(BASE.inset)
    expect(paths.radii.buttonBottomRight).toBe(BASE.buttonRadius + BASE.inset)
    expect(paths.radii.buttonBottomLeft).toBe(BASE.buttonRadius + BASE.inset)
  })

  it('keeps every field corner concentric inside the rim', () => {
    const paths = shapePaths(BASE)
    const outer = BASE.panelRadius + BASE.inset

    expect(paths.radii.panelTopLeft).toBe(outer)
    expect(paths.radii.panelTopRight).toBe(outer)
    expect(paths.radii.panelBottomLeft).toBe(outer)
    expect(paths.radii.panelTopLeft - BASE.inset).toBe(BASE.panelRadius)
  })

  it('keeps the fillet inside the gap between the field and the button', () => {
    const paths = shapePaths(BASE)
    const neck = BASE.buttonBottom - BASE.panelHeight
    const room = BASE.buttonBottom - paths.radii.buttonBottomRight - BASE.panelHeight

    expect(paths.fillet).toBeGreaterThan(0)
    expect(paths.fillet).toBeLessThanOrEqual(neck / 2)
    expect(paths.fillet).toBeLessThanOrEqual(room)
  })

  it('draws one closed path with the button bottom-left curve', () => {
    const paths = shapePaths(BASE)

    expect(paths.fill.startsWith('M ')).toBe(true)
    expect(paths.fill.endsWith('Z')).toBe(true)

    expect(paths.fill).toContain(
      `${String(BASE.buttonLeft)} ${String(BASE.buttonBottom + BASE.inset * 2)}`,
    )
  })
})
