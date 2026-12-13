import { describe, expect, it } from 'vitest'

import { RIM_INSET, shapePaths } from '@/features/image-generator/liquid-shape'

const BASE = {
  panelWidth: 848,
  panelHeight: 120,
  buttonLeft: 700,
  buttonRight: 836,
  buttonBottom: 188,
  panelRadius: 20,
  buttonRadius: 8,
  inset: RIM_INSET,
}

describe('liquid rim geometry', () => {
  it('clears the field by the rim inset on every outer edge', () => {
    const paths = shapePaths(BASE)

    expect(paths.bounds.left).toBe(-RIM_INSET)
    expect(paths.bounds.top).toBe(-RIM_INSET)
    expect(paths.bounds.width).toBe(BASE.panelWidth + RIM_INSET * 2)
    expect(paths.bounds.height).toBe(BASE.buttonBottom + RIM_INSET * 2)
  })

  it('wraps the button corner by the rim inset', () => {
    const paths = shapePaths(BASE)

    expect(paths.radii.buttonBottomRight).toBe(BASE.buttonRadius + RIM_INSET)
  })

  it('keeps the field corner concentric with the rim', () => {
    const paths = shapePaths(BASE)

    expect(paths.radii.panelTopLeft).toBe(BASE.panelRadius + RIM_INSET)
    expect(paths.radii.panelTopRight).toBe(BASE.panelRadius + RIM_INSET)
  })

  it('draws one silhouette from the field neck into the button body', () => {
    const paths = shapePaths(BASE)

    expect(paths.fillet).toBeGreaterThan(0)
    expect(paths.fill.split('M ').length).toBe(2)
    expect(paths.surfaceEnd).toBeGreaterThan(0)
    expect(paths.surfaceEnd).toBeLessThan(1)
  })
})
