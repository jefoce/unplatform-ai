import { describe, expect, it } from 'vitest'

import { shapePaths } from '@/features/image-generator/liquid-shape'

const BASE = {
  panelWidth: 848,
  panelHeight: 200,
  buttonLeft: 700,
  buttonRight: 836,
  buttonTop: 150,
  buttonBottom: 188,
  panelRadius: 20,
  buttonRadius: 8,
  gap: 4,
  inset: 12,
}

describe('liquid cut-out geometry', () => {
  it('keeps the outer bar corner concentric with the button', () => {
    const paths = shapePaths(BASE)

    expect(paths.radii.buttonBottomRight).toBe(BASE.buttonRadius + BASE.inset)
    expect(paths.radii.buttonBottomRight).toBe(BASE.panelRadius)
    expect(paths.bounds.left).toBe(0)
    expect(paths.bounds.top).toBe(0)
    expect(paths.bounds.width).toBe(BASE.panelWidth)
    expect(paths.bounds.height).toBe(BASE.panelHeight)
  })

  it('leaves the same gap between the button and the cut-out on the left and the top', () => {
    const paths = shapePaths(BASE)

    expect(BASE.buttonLeft - paths.cutout.left).toBe(BASE.gap)
    expect(BASE.buttonTop - paths.cutout.top).toBe(BASE.gap)
  })

  it('makes the cut-out corner concentric with the button corner', () => {
    const paths = shapePaths(BASE)

    expect(paths.cutout.radius).toBe(BASE.buttonRadius + BASE.gap)
  })

  it('draws the panel and a separate cut-out subpath', () => {
    const paths = shapePaths(BASE)
    const left = BASE.buttonLeft - BASE.gap
    const top = BASE.buttonTop - BASE.gap
    const radius = BASE.buttonRadius + BASE.gap

    expect(paths.panelClip.split('M ').length).toBe(3)
    expect(paths.panelClip).toContain(`${String(left + radius)} ${String(top)}`)
    expect(paths.panelClip).toContain(`${String(left)} ${String(top + radius)}`)
  })

  it('leaves a panel without a cut-out when the button sits outside it', () => {
    const paths = shapePaths({
      ...BASE,
      buttonTop: 260,
      buttonBottom: 300,
    })

    expect(paths.hasCutout).toBe(false)
    expect(paths.panelClip.split('M ').length).toBe(2)
  })
})
