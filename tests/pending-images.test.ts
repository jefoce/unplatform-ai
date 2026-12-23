import { describe, expect, it } from 'vitest'

import {
  glowGradientStops,
  maskGradientStops,
  parseColor,
  parseRingStops,
} from '@/features/history/status/pending-paint'

import { required } from './helpers/required'

describe('pending images', () => {
  it('parses hex and rgb colors', () => {
    expect(parseColor('#a8ff3e')).toEqual({ red: 168, green: 255, blue: 62, alpha: 1 })
    expect(parseColor('#abc')).toEqual({ red: 170, green: 187, blue: 204, alpha: 1 })

    expect(parseColor('rgba(231, 41, 48, 0.5)')).toEqual({
      red: 231,
      green: 41,
      blue: 48,
      alpha: 0.5,
    })

    expect(parseColor('rgb(1 2 3 / 25%)')).toEqual({ red: 1, green: 2, blue: 3, alpha: 0.25 })
    expect(parseColor('not-a-color')).toBeNull()
  })

  it('bakes the glow color with its tone alpha', () => {
    expect(glowGradientStops({ tone: 'accent', color: '#a8ff3e' })).toEqual([
      { offset: 0, color: 'rgba(168, 255, 62, 0.32)' },
      { offset: 0.9, color: 'rgba(168, 255, 62, 0)' },
    ])

    expect(glowGradientStops({ tone: 'gray', color: '#e4e6e9' })).toEqual([
      { offset: 0, color: 'rgba(228, 230, 233, 0.18)' },
      { offset: 0.9, color: 'rgba(228, 230, 233, 0)' },
    ])

    expect(glowGradientStops({ tone: 'red', color: '#e72930' })).toEqual([
      { offset: 0, color: 'rgba(231, 41, 48, 0.22)' },
      { offset: 0.9, color: 'rgba(231, 41, 48, 0)' },
    ])

    expect(glowGradientStops({ tone: 'accent', color: 'not-a-color' })).toBeNull()
  })

  it('fades every glow to zero before the scale edge', () => {
    for (const color of ['#a8ff3e', '#e4e6e9', '#e72930']) {
      for (const tone of ['accent', 'gray', 'red'] as const) {
        const stops = glowGradientStops({ tone, color })
        const last = stops?.at(-1)

        expect(last?.offset).toBeLessThanOrEqual(0.92)
        expect(last?.color).toMatch(/, 0\)$/)
      }
    }
  })

  it('parses the accent ring token stops', () => {
    const stops = required(
      parseRingStops(
        '#a8ff3e 0deg, #c6ff7a 120deg, #f9f8fa 170deg, #c6ff7a 220deg, #a8ff3e 360deg',
      ),
      'accent ring stops',
    )

    expect(stops).toHaveLength(5)
    expect(required(stops[0], 'stop 0').offset).toBeCloseTo(0)
    expect(required(stops[0], 'stop 0').color).toBe('#a8ff3e')
    expect(required(stops[1], 'stop 1').offset).toBeCloseTo(1 / 3)
    expect(required(stops[2], 'stop 2').offset).toBeCloseTo(170 / 360)
    expect(required(stops[2], 'stop 2').color).toBe('#f9f8fa')
    expect(required(stops[3], 'stop 3').offset).toBeCloseTo(220 / 360)
    expect(required(stops[4], 'stop 4').offset).toBeCloseTo(1)
    expect(parseRingStops('not-a-stop')).toBeNull()
  })

  it('maps the ring band onto the closest-side radius', () => {
    const ring = maskGradientStops({ band: 'ring', radius: 100 })

    expect(ring).toHaveLength(8)
    expect(required(ring[0], 'ring 0').offset).toBeCloseTo(0.53)
    expect(required(ring[0], 'ring 0').alpha).toBe(0)
    expect(required(ring[3], 'ring 3').offset).toBeCloseTo(0.5925)
    expect(required(ring[3], 'ring 3').alpha).toBe(1)
    expect(required(ring[4], 'ring 4').offset).toBeCloseTo(0.6075)
    expect(required(ring[4], 'ring 4').alpha).toBe(1)
    expect(required(ring[7], 'ring 7').offset).toBeCloseTo(0.67)
    expect(required(ring[7], 'ring 7').alpha).toBe(0)
  })

  it('maps the halo band and clamps tiny radii into the gradient range', () => {
    const halo = maskGradientStops({ band: 'halo', radius: 100 })

    expect(halo).toHaveLength(8)
    expect(required(halo[0], 'halo 0').offset).toBeCloseTo(0.46)
    expect(required(halo[7], 'halo 7').offset).toBeCloseTo(0.74)

    for (const stop of maskGradientStops({ band: 'halo', radius: 5 })) {
      expect(stop.offset).toBeGreaterThanOrEqual(0)
      expect(stop.offset).toBeLessThanOrEqual(1)
    }
  })
})
