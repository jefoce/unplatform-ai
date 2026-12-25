import { z } from 'zod'

import { type Grade, GradeSchema, isSameGrade, NEUTRAL_GRADE } from './grade'

export const LOOK_NAME_MAX = 40

/**
 * Most looks one user can save.
 */
export const LOOKS_MAX = 100

/**
 * One look the user saved, stored as `grade-looks/<id>.json`.
 */
export const GradeLookSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(LOOK_NAME_MAX),
  createdAt: z.string(),
  grade: GradeSchema,
})

export type GradeLook = z.infer<typeof GradeLookSchema>

export const GradeLookCreateSchema = GradeLookSchema.pick({ name: true, grade: true })

export type GradeLookCreate = z.infer<typeof GradeLookCreateSchema>

export interface GradeLookOption {
  id: string
  name: string
  grade: Grade
}

interface LookParams {
  id: string
  name: string
  settings: Partial<Grade>
}

function look(params: LookParams): GradeLookOption {
  const { id, name, settings } = params

  return { id, name, grade: { ...NEUTRAL_GRADE, ...settings, look: id } }
}

/**
 * Built-in looks in panel order.
 */
export const BUILTIN_LOOKS: readonly GradeLookOption[] = [
  look({
    id: 'natural',
    name: 'Natural',
    settings: { contrast: 8, highlights: -10, shadows: 10, vibrance: 15 },
  }),
  look({
    id: 'warm',
    name: 'Warm',
    settings: { warmth: 28, contrast: 6, shadows: 8, vibrance: 12 },
  }),
  look({
    id: 'cool',
    name: 'Cool',
    settings: { warmth: -26, tint: 4, contrast: 10, saturation: -6 },
  }),
  look({
    id: 'cinematic',
    name: 'Cinematic',
    settings: {
      contrast: 18,
      highlights: -18,
      saturation: -8,
      splitAmount: 45,
      splitShadowHue: 215,
      splitHighlightHue: 65,
      fade: 8,
      vignette: 18,
    },
  }),
  look({
    id: 'film-65mm',
    name: 'Film 65mm',
    settings: {
      warmth: 4,
      contrast: 10,
      highlights: -18,
      vibrance: 8,
      fade: 8,
      halation: 16,
      bloom: 10,
      grain: 18,
      grainSize: '65mm',
      grainColor: 20,
      vignette: 8,
      aberration: 6,
    },
  }),
  look({
    id: 'film-35mm',
    name: 'Film 35mm',
    settings: {
      warmth: 8,
      contrast: 12,
      highlights: -22,
      vibrance: 10,
      fade: 14,
      halation: 50,
      bloom: 22,
      grain: 34,
      grainSize: '35mm',
      grainColor: 30,
      soften: 30,
      vignette: 16,
      aberration: 18,
      distortion: 12,
      edgeBlur: 16,
      weave: 15,
    },
  }),
  look({
    id: 'film-16mm',
    name: '16mm',
    settings: {
      warmth: 12,
      contrast: 16,
      highlights: -14,
      saturation: -10,
      fade: 22,
      halation: 70,
      bloom: 34,
      grain: 44,
      grainSize: '16mm',
      grainColor: 35,
      soften: 55,
      vignette: 30,
      aberration: 38,
      distortion: 28,
      edgeBlur: 35,
      weave: 35,
      flicker: 15,
      dust: 15,
    },
  }),
  look({
    id: 'film-8mm',
    name: '8mm',
    settings: {
      warmth: 24,
      contrast: 22,
      highlights: -10,
      saturation: -14,
      fade: 34,
      halation: 90,
      bloom: 50,
      grain: 54,
      grainSize: '8mm',
      grainColor: 40,
      soften: 75,
      vignette: 60,
      aberration: 60,
      distortion: 38,
      edgeBlur: 60,
      weave: 70,
      flicker: 45,
      dust: 55,
    },
  }),
  look({
    id: 'vintage-lens',
    name: 'Vintage lens',
    settings: {
      warmth: 10,
      contrast: -4,
      highlights: -10,
      fade: 10,
      halation: 20,
      bloom: 60,
      soften: 25,
      vignette: 45,
      aberration: 75,
      distortion: 60,
      edgeBlur: 80,
    },
  }),
  look({
    id: 'black-and-white',
    name: 'B&W',
    settings: { saturation: -100, contrast: 24, highlights: 8, shadows: -8 },
  }),
  look({
    id: 'faded',
    name: 'Faded',
    settings: { contrast: -18, saturation: -22, warmth: 6, fade: 45, shadows: 14 },
  }),
  look({
    id: 'bleach',
    name: 'Bleach',
    settings: { contrast: 42, saturation: -48, highlights: 12, vibrance: -10 },
  }),
]

/**
 * Settings of a look on the picture being graded. The match belongs to a picture, not to
 * a look, so the current one stays.
 */
export function applyLook(current: Grade, option: GradeLookOption): Grade {
  return { ...option.grade, match: current.match, look: option.id }
}

/**
 * Name of the look a grade still equals, or Custom once a slider moved.
 */
export function lookNameOf(grade: Grade, options: readonly GradeLookOption[]): string {
  if (isSameGrade({ ...grade, match: null }, NEUTRAL_GRADE)) {
    return 'Original'
  }

  const found = options.find((option) => {
    return isSameGrade({ ...grade, match: null }, { ...option.grade, match: null })
  })

  return found?.name ?? 'Custom'
}
