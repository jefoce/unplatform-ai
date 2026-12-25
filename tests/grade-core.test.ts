import { describe, expect, it } from 'vitest'

import {
  engineGradeOf,
  GradeSchema,
  isNeutralGrade,
  NEUTRAL_GRADE,
  resetGradeSection,
} from '@/core/grade/grade'
import { applyLook, BUILTIN_LOOKS, lookNameOf } from '@/core/grade/looks'
import { GRADE_SLIDER_IDS, GRADE_SLIDERS } from '@/core/grade/sliders'
import { NEUTRAL_GRADE as ENGINE_NEUTRAL } from '@/server/tools/grade/engine/settings.mjs'
import { pictureStats } from '@/server/tools/grade/engine/stats.mjs'

const STATS = { mean: [0.5, 0, 0], spread: [0.1, 0.1, 0.1] }

describe('grade settings', () => {
  it('starts exactly at the neutral settings of the engine', () => {
    expect(engineGradeOf(NEUTRAL_GRADE)).toEqual(ENGINE_NEUTRAL)
    expect(isNeutralGrade(NEUTRAL_GRADE)).toBe(true)
  })

  it('loads an older file that misses newer sliders', () => {
    expect(GradeSchema.parse({ exposure: 1 })).toEqual({ ...NEUTRAL_GRADE, exposure: 1 })
  })

  it('refuses values outside a slider', () => {
    for (const id of GRADE_SLIDER_IDS) {
      const { min, max } = GRADE_SLIDERS[id]

      expect(GradeSchema.safeParse({ [id]: max }).success, id).toBe(true)
      expect(GradeSchema.safeParse({ [id]: max + 1 }).success, id).toBe(false)
      expect(GradeSchema.safeParse({ [id]: min - 1 }).success, id).toBe(false)
    }
  })

  it('renders a section that is off as neutral but keeps its sliders', () => {
    const grade = GradeSchema.parse({ warmth: 40, off: ['color'] })

    expect(grade.warmth).toBe(40)
    expect(engineGradeOf(grade).warmth).toBe(0)
    expect(isNeutralGrade(grade)).toBe(true)
  })

  it('resets one section and leaves the others', () => {
    const grade = GradeSchema.parse({ warmth: 40, grain: 30, grainSize: '8mm', off: ['film'] })

    expect(resetGradeSection(grade, 'film')).toMatchObject({
      warmth: 40,
      grain: 0,
      grainSize: '35mm',
      off: [],
    })
  })
})

describe('looks', () => {
  it.each(BUILTIN_LOOKS)('$name survives JSON and changes the picture', (look) => {
    expect(GradeSchema.parse(JSON.parse(JSON.stringify(look.grade)))).toEqual(look.grade)
    expect(isNeutralGrade(look.grade)).toBe(false)
    expect(lookNameOf(look.grade, BUILTIN_LOOKS)).toBe(look.name)
  })

  it('has names and ids that never repeat', () => {
    expect(
      new Set(
        BUILTIN_LOOKS.map((look) => {
          return look.id
        }),
      ).size,
    ).toBe(BUILTIN_LOOKS.length)

    expect(
      new Set(
        BUILTIN_LOOKS.map((look) => {
          return look.name
        }),
      ).size,
    ).toBe(BUILTIN_LOOKS.length)
  })

  it('shows Custom once a slider moved and Original at zero', () => {
    const [look] = BUILTIN_LOOKS

    expect(lookNameOf({ ...(look?.grade ?? NEUTRAL_GRADE), tint: 1 }, BUILTIN_LOOKS)).toBe('Custom')
    expect(lookNameOf(NEUTRAL_GRADE, BUILTIN_LOOKS)).toBe('Original')
  })

  it('keeps the match of the picture when a look is picked', () => {
    const match = { amount: 50, reference: STATS, source: STATS }
    const [look] = BUILTIN_LOOKS

    if (look === undefined) {
      throw new Error('No looks')
    }

    expect(applyLook({ ...NEUTRAL_GRADE, match }, look).match).toEqual(match)
  })
})

describe('picture stats', () => {
  it('measures a flat picture and skips see-through pixels', () => {
    const gray = [128, 128, 128, 255]
    const clearRed = [255, 0, 0, 0]
    const { mean, spread } = pictureStats(Uint8Array.from([...gray, ...clearRed, ...gray]), 4)

    expect(mean[0]).toBeCloseTo(0.6, 1)
    expect(Math.abs(mean[1] ?? 1)).toBeLessThan(0.001)
    expect(spread[0]).toBeLessThan(0.001)
  })
})
