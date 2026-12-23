import { describe, expect, it } from 'vitest'

import { maskCompositeDetailLine } from '@/core/mask/composite-report'

import {
  compositeScene,
  inside,
  lightColor,
  plainSource,
  type Rect,
} from './helpers/mask-light-scene'

async function assertLightUnchangedReport(): Promise<void> {
  const width = 256
  const height = 192
  const mask: Rect = { x: 88, y: 56, width: 80, height: 80 }

  const result = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      const base = plainSource(width, x)

      if (!inside(mask, x, y)) {
        return base
      }

      return { r: base.r + 40, g: base.g + 40, b: base.b + 40 }
    },
  })

  expect(result.report).not.toBeNull()

  if (result.report === null) {
    return
  }

  expect(result.report).toMatchObject({ blending: 'natural', light: 'unchanged' })
  expect(maskCompositeDetailLine(result.report)).toContain('Light: unchanged')
}

async function assertPlaneOmitsLight(): Promise<void> {
  const width = 256
  const height = 192
  const mask: Rect = { x: 88, y: 56, width: 80, height: 80 }

  const result = await compositeScene({
    width,
    height,
    mask,
    isGuide: false,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      const base = plainSource(width, x)

      if (!inside(mask, x, y)) {
        return base
      }

      return { r: base.r + 40, g: base.g + 40, b: base.b + 40 }
    },
  })

  expect(result.report).not.toBeNull()

  if (result.report === null) {
    return
  }

  expect(result.report).toMatchObject({ blending: 'natural' })
  expect(result.report).not.toHaveProperty('light')
  expect(maskCompositeDetailLine(result.report)).not.toContain('Light:')
}

async function assertLightSpreadAndSimpleReports(): Promise<void> {
  const width = 320
  const height = 240
  const mask: Rect = { x: 100, y: 80, width: 80, height: 80 }

  const natural = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      return lightColor({ width, x, y, mask, amplitude: 50, falloff: 35 })
    },
  })

  expect(natural.report).not.toBeNull()

  if (natural.report === null) {
    return
  }

  expect(natural.report).toMatchObject({ blending: 'natural', light: 'spread' })
  expect(maskCompositeDetailLine(natural.report)).toContain('Light: spread')

  const simple = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      return lightColor({ width, x, y, mask, amplitude: 50, falloff: 35 })
    },
    blending: 'simple',
  })

  expect(simple.report).not.toBeNull()

  if (simple.report === null) {
    return
  }

  expect(simple.report).not.toHaveProperty('light')
  expect(maskCompositeDetailLine(simple.report)).not.toContain('Light:')
}

describe('mask light spill report', () => {
  it('reports light unchanged with its detail token when the light outside does not change', async () => {
    await assertLightUnchangedReport()
  }, 30_000)

  it('omits the light token from a natural plane report', async () => {
    await assertPlaneOmitsLight()
  }, 30_000)

  it('reports light spread with its detail token and omits it in simple mode', async () => {
    await assertLightSpreadAndSimpleReports()
  }, 30_000)
})
