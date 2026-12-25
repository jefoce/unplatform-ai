import { describe, expect, it } from 'vitest'

import { createGrader } from '../src/server/tools/grade/engine/grader.mjs'
import { gradePoint, toneCurve } from '../src/server/tools/grade/engine/point.mjs'
import { type GradeSettings, NEUTRAL_GRADE } from '../src/server/tools/grade/engine/settings.mjs'
import { GRADE_POINT_CASES, type Rgb } from './helpers/grade-point-cases'

const CORNERS = [-100, 0, 100]

const TONE_CORNERS = Array.from({ length: 4 * 3 * 3 * 3 }, (_, index) => {
  return {
    exposure: [-3, 0, 0.5, 3][index % 4] ?? 0,
    contrast: CORNERS[Math.floor(index / 4) % 3] ?? 0,
    highlights: CORNERS[Math.floor(index / 12) % 3] ?? 0,
    shadows: CORNERS[Math.floor(index / 36)] ?? 0,
  }
})

const EVERYTHING: GradeSettings = {
  ...NEUTRAL_GRADE,
  exposure: 0.4,
  contrast: 25,
  highlights: -30,
  shadows: 20,
  warmth: 20,
  tint: 5,
  saturation: -10,
  vibrance: 25,
  splitAmount: 40,
  fade: 20,
  halation: 40,
  bloom: 30,
  grain: 35,
  grainSize: 1.6,
  vignette: 30,
  soften: 20,
  grainColor: 30,
  dust: 60,
  weave: 40,
  flicker: 30,
  distortion: 40,
  aberration: 50,
  edgeBlur: 40,
}

interface Picture {
  width: number
  height: number
  channels: 3 | 4
}

/** Colour ramps with one bright lamp, so glow has something to work on. */
function scene(picture: Picture): Uint8Array {
  const { width, height, channels } = picture

  return Uint8Array.from({ length: width * height * channels }, (_, index) => {
    const pixel = Math.floor(index / channels)
    const x = (pixel % width) / width
    const y = Math.floor(pixel / width) / height
    const channel = index % channels
    const isLamp = Math.hypot(x - 0.7, (y - 0.3) * (height / width)) < 0.04

    if (channel === 3) {
      return pixel % 200
    }

    if (isLamp) {
      return 255
    }

    return [200 * x, 180 * y, 120 * (1 - x) + 40][channel] ?? 0
  })
}

function render(picture: Picture, settings: Partial<GradeSettings>, frame = 0): Uint8Array {
  const source = scene(picture)
  const out = new Uint8Array(source.length)

  createGrader(picture).render({
    source,
    out,
    settings: { ...NEUTRAL_GRADE, ...settings },
    frame,
  })

  return out
}

function largestDifference(a: Uint8Array, b: Uint8Array): number {
  return a.reduce((largest, value, index) => {
    return Math.max(largest, Math.abs(value - (b[index] ?? 0)))
  }, 0)
}

function checksum(bytes: Uint8Array): number {
  return bytes.reduce((sum, value) => {
    return (Math.imul(sum, 31) + value) >>> 0
  }, 0)
}

const SMALL: Picture = { width: 160, height: 90, channels: 3 }

function mean(bytes: Uint8Array, channel: number): number {
  let sum = 0

  for (let index = channel; index < bytes.length; index += 3) {
    sum += bytes[index] ?? 0
  }

  return sum / (bytes.length / 3)
}

function luma(bytes: Uint8Array): number {
  return mean(bytes, 0) + mean(bytes, 1) + mean(bytes, 2)
}

function warmth(bytes: Uint8Array): number {
  return mean(bytes, 0) - mean(bytes, 2)
}

describe('grade colour math', () => {
  it.each(GRADE_POINT_CASES)('$name matches the plan', ({ settings, input, output }) => {
    const srgb: Rgb = [input[0] / 255, input[1] / 255, input[2] / 255]
    const graded = gradePoint(srgb, { ...NEUTRAL_GRADE, ...settings })

    for (const [channel, value] of graded.entries()) {
      expect(Math.abs(value * 255 - (output[channel] ?? 0))).toBeLessThan(0.05)
    }
  })

  it.each(TONE_CORNERS)('keeps the tone curve rising at %j', (corner) => {
    const settings = { ...NEUTRAL_GRADE, ...corner }

    const curve = Array.from({ length: 201 }, (_, step) => {
      return toneCurve(step / 200, settings)
    })

    for (const [step, value] of curve.entries()) {
      expect(value).toBeGreaterThanOrEqual((curve[step - 1] ?? 0) - 1e-9)
    }
  })
})

describe('grade render', () => {
  it('leaves every byte alone when nothing changed', () => {
    const picture: Picture = { ...SMALL, channels: 4 }

    expect(render(picture, {})).toEqual(scene(picture))
  })

  it('mixes only the colors by strength', () => {
    const colors = { exposure: 0.4, warmth: 40, fade: 20 }

    expect(render(SMALL, { ...colors, strength: 0 })).toEqual(scene(SMALL))

    expect(render(SMALL, { ...colors, grain: 60, strength: 0 })).toEqual(
      render(SMALL, { grain: 60 }),
    )
  })

  it('copies transparency', () => {
    const picture: Picture = { ...SMALL, channels: 4 }
    const source = scene(picture)
    const still = { ...EVERYTHING, distortion: 0, aberration: 0, weave: 0 }
    const out = render(picture, still)

    for (let index = 3; index < out.length; index += 4) {
      expect(out[index]).toBe(source[index])
    }
  })

  it('gives the same bytes when it renders in place', () => {
    const pixels = scene(SMALL)

    createGrader(SMALL).render({ source: pixels, out: pixels, settings: EVERYTHING, frame: 2 })

    expect(pixels).toEqual(render(SMALL, EVERYTHING, 2))
  })

  it('moves each measure the right way', () => {
    const base = render(SMALL, {})

    expect(luma(render(SMALL, { exposure: 1 }))).toBeGreaterThan(luma(base))
    expect(luma(render(SMALL, { shadows: 100 }))).toBeGreaterThan(luma(base))
    expect(luma(render(SMALL, { highlights: -100 }))).toBeLessThan(luma(base))
    expect(luma(render(SMALL, { vignette: 100 }))).toBeLessThan(luma(base))
    expect(luma(render(SMALL, { vignette: -100 }))).toBeGreaterThan(luma(base))
    expect(luma(render(SMALL, { bloom: 100 }))).toBeGreaterThan(luma(base))
    expect(warmth(render(SMALL, { warmth: 100 }))).toBeGreaterThan(warmth(base))
    expect(warmth(render(SMALL, { halation: 100 }))).toBeGreaterThan(warmth(base))
  })

  it('repeats the grain of a frame and changes it on the next', () => {
    const first = render(SMALL, { grain: 60 }, 7)

    expect(render(SMALL, { grain: 60 }, 7)).toEqual(first)
    expect(render(SMALL, { grain: 60 }, 8)).not.toEqual(first)
  })

  it('does not depend on what the grader rendered before', () => {
    const source = scene(SMALL)
    const out = new Uint8Array(source.length)
    const grader = createGrader(SMALL)

    grader.render({
      source,
      out,
      settings: { ...EVERYTHING, exposure: -2, grainSize: 9 },
      frame: 0,
    })

    grader.render({ source, out, settings: EVERYTHING, frame: 4 })

    expect(out).toEqual(render(SMALL, EVERYTHING, 4))
  })

  it('keeps a look the same in the preview and the full render', () => {
    const full: Picture = { width: 960, height: 1080, channels: 3 }
    const half: Picture = { width: 480, height: 540, channels: 3 }
    // Dust and grain have pixels of their own, so they never match one by one.
    const settings = { ...EVERYTHING, grain: 0, dust: 0 }
    const large = render(full, settings)
    const small = render(half, settings)
    let sum = 0

    for (let index = 0; index < small.length; index += 3) {
      const pixel = index / 3
      const x = (pixel % half.width) * 2
      const y = Math.floor(pixel / half.width) * 2

      sum += Math.abs((small[index] ?? 0) - (large[(y * full.width + x) * 3] ?? 0))
    }

    expect(sum / (small.length / 3)).toBeLessThan(1)
  })

  it('renders the bytes recorded for 0.7.0', () => {
    const out = render({ width: 320, height: 180, channels: 3 }, EVERYTHING, 3)

    expect(largestDifference(out, scene({ width: 320, height: 180, channels: 3 }))).toBeGreaterThan(
      20,
    )

    expect(checksum(out)).toBe(1_440_236_206)
  })
})

describe('film and lens effects', () => {
  it('shows every film and lens effect clearly at full strength', () => {
    const picture: Picture = { width: 640, height: 360, channels: 3 }
    const base = render(picture, {})

    const changes = (
      [
        'halation',
        'bloom',
        'grain',
        'dust',
        'weave',
        'vignette',
        'soften',
        'edgeBlur',
        'distortion',
        'aberration',
      ] as const
    ).map((id) => {
      return [id, largestDifference(render(picture, { [id]: 100 }, 5), base)] as const
    })

    for (const [id, change] of changes) {
      expect(change, id).toBeGreaterThan(5)
    }
  })

  it('bends lines without opening an edge, and splits colors only near the corners', () => {
    const picture: Picture = { width: 400, height: 300, channels: 3 }
    const { width, height } = picture
    const white = new Uint8Array(width * height * 3).fill(255)
    const out = new Uint8Array(white.length)
    const settings = { ...NEUTRAL_GRADE, distortion: 100, aberration: 100, weave: 100 }

    createGrader(picture).render({ source: white, out, settings, frame: 9 })

    expect(
      out.every((value) => {
        return value === 255
      }),
    ).toBe(true)

    const lines = white.map((_, index) => {
      return (Math.floor(index / 3) % width) % 20 < 10 ? 255 : 0
    })

    createGrader(picture).render({
      source: lines,
      out,
      settings: { ...NEUTRAL_GRADE, aberration: 100 },
      frame: 0,
    })

    const split = (x: number, y: number): number => {
      let sum = 0

      for (let at = x; at < x + 40; at += 1) {
        const index = (y * width + at) * 3

        sum += Math.abs((out[index] ?? 0) - (out[index + 2] ?? 0))
      }

      return sum
    }

    expect(split(0, 2)).toBeGreaterThan(split(180, 150) * 4)
  })
})
