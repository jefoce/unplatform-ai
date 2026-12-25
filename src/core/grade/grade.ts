import { isEqual, isNil } from 'lodash-es'
import { z } from 'zod'

import {
  GRADE_AMOUNT,
  GRADE_EFFECT_IDS,
  GRADE_HUE,
  GRADE_SECTIONS,
  GRADE_SLIDER_IDS,
  GRADE_SLIDERS,
  type GradeSection,
  type GradeSlider,
  type GradeSliderId,
} from './sliders'

export const GRAIN_SIZES = ['65mm', '35mm', '16mm', '8mm'] as const

export type GrainSize = (typeof GRAIN_SIZES)[number]

/**
 * Grain cell in pixels on a 1080 px short side.
 */
const GRAIN_CELL = { '65mm': 1.3, '35mm': 1.9, '16mm': 2.7, '8mm': 3.8 } satisfies Record<
  GrainSize,
  number
>

const ChannelValuesSchema = z.array(z.number()).length(3)

/**
 * Mean and spread of a picture per OKLab channel.
 */
export const PictureStatsSchema = z.object({
  mean: ChannelValuesSchema,
  spread: ChannelValuesSchema,
})

export type PictureStats = z.infer<typeof PictureStatsSchema>

/**
 * Colour mood copied from a reference picture. `source` belongs to the picture being
 * graded, so a pasted grade measures it again.
 */
const GradeMatchSchema = z.object({
  amount: z.number().min(GRADE_AMOUNT.min).max(GRADE_AMOUNT.max),
  reference: PictureStatsSchema,
  source: PictureStatsSchema,
})

export type GradeMatch = z.infer<typeof GradeMatchSchema>

function sliderSchema(slider: GradeSlider) {
  return z.number().min(slider.min).max(slider.max).default(0)
}

const HueSchema = z.number().min(GRADE_HUE.min).max(GRADE_HUE.max)

/**
 * Every setting of one grade. Each field has a neutral default, so an older file
 * loads after a slider is added.
 */
export const GradeSchema = z.object({
  look: z.string().max(80).nullable().default(null),
  strength: z.number().min(GRADE_AMOUNT.min).max(GRADE_AMOUNT.max).default(100),
  effects: z.number().min(GRADE_AMOUNT.min).max(GRADE_AMOUNT.max).default(100),
  match: GradeMatchSchema.nullable().default(null),
  exposure: sliderSchema(GRADE_SLIDERS.exposure),
  contrast: sliderSchema(GRADE_SLIDERS.contrast),
  highlights: sliderSchema(GRADE_SLIDERS.highlights),
  shadows: sliderSchema(GRADE_SLIDERS.shadows),
  warmth: sliderSchema(GRADE_SLIDERS.warmth),
  tint: sliderSchema(GRADE_SLIDERS.tint),
  saturation: sliderSchema(GRADE_SLIDERS.saturation),
  vibrance: sliderSchema(GRADE_SLIDERS.vibrance),
  splitAmount: sliderSchema(GRADE_SLIDERS.splitAmount),
  splitShadowHue: HueSchema.default(230),
  splitHighlightHue: HueSchema.default(70),
  fade: sliderSchema(GRADE_SLIDERS.fade),
  halation: sliderSchema(GRADE_SLIDERS.halation),
  bloom: sliderSchema(GRADE_SLIDERS.bloom),
  grain: sliderSchema(GRADE_SLIDERS.grain),
  grainSize: z.enum(GRAIN_SIZES).default('35mm'),
  grainColor: sliderSchema(GRADE_SLIDERS.grainColor),
  dust: sliderSchema(GRADE_SLIDERS.dust),
  weave: sliderSchema(GRADE_SLIDERS.weave),
  flicker: sliderSchema(GRADE_SLIDERS.flicker),
  vignette: sliderSchema(GRADE_SLIDERS.vignette),
  soften: sliderSchema(GRADE_SLIDERS.soften),
  edgeBlur: sliderSchema(GRADE_SLIDERS.edgeBlur),
  distortion: sliderSchema(GRADE_SLIDERS.distortion),
  aberration: sliderSchema(GRADE_SLIDERS.aberration),
  off: z.array(z.enum(GRADE_SECTIONS)).default([]),
})

export type Grade = z.infer<typeof GradeSchema>

export const NEUTRAL_GRADE: Grade = GradeSchema.parse({})

interface EngineMatchStats {
  sourceMean: number[]
  sourceSpread: number[]
  referenceMean: number[]
  referenceSpread: number[]
}

/**
 * Plain numbers the engine renders. Mirrors `GradeSettings` of the engine modules.
 */
export interface EngineGrade extends Record<GradeSliderId, number> {
  strength: number
  match: number
  matchStats: EngineMatchStats | null
  splitShadowHue: number
  splitHighlightHue: number
  grainSize: number
}

const EFFECT_IDS: readonly GradeSliderId[] = GRADE_EFFECT_IDS

function sliderValue(grade: Grade, id: GradeSliderId): number {
  if (grade.off.includes(GRADE_SLIDERS[id].section)) {
    return 0
  }

  if (EFFECT_IDS.includes(id)) {
    return (grade[id] * grade.effects) / 100
  }

  return grade[id]
}

function matchStatsOf(match: GradeMatch | null): EngineMatchStats | null {
  if (isNil(match)) {
    return null
  }

  return {
    sourceMean: match.source.mean,
    sourceSpread: match.source.spread,
    referenceMean: match.reference.mean,
    referenceSpread: match.reference.spread,
  }
}

/**
 * Engine numbers for one grade. A section that is off renders as if its sliders were 0, and
 * the Effects amount is already in the film and lens sliders.
 */
export function engineGradeOf(grade: Grade): EngineGrade {
  const sliders = Object.fromEntries(
    GRADE_SLIDER_IDS.map((id) => {
      return [id, sliderValue(grade, id)]
    }),
  ) as Record<GradeSliderId, number>

  return {
    ...sliders,
    strength: grade.strength,
    match: grade.match?.amount ?? 0,
    matchStats: matchStatsOf(grade.match),
    splitShadowHue: grade.splitShadowHue,
    splitHighlightHue: grade.splitHighlightHue,
    grainSize: GRAIN_CELL[grade.grainSize],
  }
}

/** A grain color without grain colors nothing. */
const COLOR_IDS = GRADE_SLIDER_IDS.filter((id) => {
  return id !== 'grainColor' && !EFFECT_IDS.includes(id)
})

/**
 * True when a grade does more than change colors, so a color table can not hold all of it.
 */
export function hasGradeEffects(grade: Grade): boolean {
  const engine = engineGradeOf(grade)

  return EFFECT_IDS.some((id) => {
    return engine[id] !== 0
  })
}

/**
 * True when a grade looks different from frame to frame, also on a picture that stands still.
 */
export function hasMovingEffects(grade: Grade): boolean {
  const { grain, dust, weave, flicker } = engineGradeOf(grade)

  return grain + dust + weave + flicker > 0
}

/** The grade for a picture that never moves. One frozen moment of shake or flicker is only an error. */
export function stillGrade(grade: Grade): Grade {
  return { ...grade, weave: 0, flicker: 0 }
}

/** The colors of a grade without its film and lens effects. */
export function gradeColors(grade: Grade): Grade {
  return { ...grade, effects: 0 }
}

/**
 * True when a grade leaves every pixel as it is.
 */
export function isNeutralGrade(grade: Grade): boolean {
  const engine = engineGradeOf(grade)

  const hasColors =
    engine.match !== 0 ||
    COLOR_IDS.some((id) => {
      return engine[id] !== 0
    })

  return !hasGradeEffects(grade) && (engine.strength === 0 || !hasColors)
}

/**
 * True when two grades hold the same settings, whatever their look is called.
 */
export function isSameGrade(left: Grade, right: Grade): boolean {
  return isEqual({ ...left, look: null }, { ...right, look: null })
}

/**
 * The grade with one section back at its defaults and switched on.
 */
export function resetGradeSection(grade: Grade, section: GradeSection): Grade {
  const cleared = Object.fromEntries(
    GRADE_SLIDER_IDS.filter((id) => {
      return GRADE_SLIDERS[id].section === section
    }).map((id) => {
      return [id, 0]
    }),
  )

  const next: Grade = {
    ...grade,
    ...cleared,
    look: null,
    off: grade.off.filter((item) => {
      return item !== section
    }),
  }

  if (section === 'color') {
    const { splitShadowHue, splitHighlightHue } = NEUTRAL_GRADE

    return { ...next, splitShadowHue, splitHighlightHue }
  }

  if (section === 'film') {
    return { ...next, grainSize: NEUTRAL_GRADE.grainSize }
  }

  return next
}

/** The grade with some settings changed. It is no named look any more. */
export function patchGrade(grade: Grade, patch: Partial<Grade>): Grade {
  return { ...grade, ...patch, look: null }
}

/** Switches one section off or on again. Its sliders keep their values. */
export function toggleGradeSection(grade: Grade, section: GradeSection): Grade {
  const rest = grade.off.filter((item) => {
    return item !== section
  })

  if (rest.length === grade.off.length) {
    rest.push(section)
  }

  return { ...grade, off: rest, look: null }
}
