export const GRADE_SECTIONS = ['light', 'color', 'film', 'lens'] as const

export type GradeSection = (typeof GRADE_SECTIONS)[number]

export interface GradeSlider {
  label: string
  min: number
  max: number
  step: number
  section: GradeSection

  /** Only moves from frame to frame, so a still picture has no use for it. */
  isMotion?: boolean
}

const BIPOLAR = { min: -100, max: 100, step: 1 } as const
const AMOUNT = { min: 0, max: 100, step: 1 } as const

/**
 * Every slider of the four sections, in panel order. Zero always means no change.
 */
export const GRADE_SLIDERS = {
  exposure: { label: 'Exposure', min: -3, max: 3, step: 0.05, section: 'light' },
  contrast: { label: 'Contrast', ...BIPOLAR, section: 'light' },
  highlights: { label: 'Highlights', ...BIPOLAR, section: 'light' },
  shadows: { label: 'Shadows', ...BIPOLAR, section: 'light' },
  warmth: { label: 'Warmth', ...BIPOLAR, section: 'color' },
  tint: { label: 'Tint', ...BIPOLAR, section: 'color' },
  saturation: { label: 'Saturation', ...BIPOLAR, section: 'color' },
  vibrance: { label: 'Vibrance', ...BIPOLAR, section: 'color' },
  splitAmount: { label: 'Split tone', ...AMOUNT, section: 'color' },
  fade: { label: 'Fade', ...AMOUNT, section: 'film' },
  halation: { label: 'Halation', ...AMOUNT, section: 'film' },
  bloom: { label: 'Bloom', ...AMOUNT, section: 'film' },
  grain: { label: 'Grain', ...AMOUNT, section: 'film' },
  grainColor: { label: 'Grain color', ...AMOUNT, section: 'film' },
  dust: { label: 'Dust', ...AMOUNT, section: 'film' },
  weave: { label: 'Film shake', ...AMOUNT, section: 'film', isMotion: true },
  flicker: { label: 'Flicker', ...AMOUNT, section: 'film', isMotion: true },
  vignette: { label: 'Vignette', ...BIPOLAR, section: 'lens' },
  soften: { label: 'Soften', ...AMOUNT, section: 'lens' },
  edgeBlur: { label: 'Edge blur', ...AMOUNT, section: 'lens' },
  distortion: { label: 'Distortion', ...AMOUNT, section: 'lens' },
  aberration: { label: 'Chromatic aberration', ...AMOUNT, section: 'lens' },
} as const satisfies Record<string, GradeSlider>

export type GradeSliderId = keyof typeof GRADE_SLIDERS

export const GRADE_SLIDER_IDS = Object.keys(GRADE_SLIDERS) as GradeSliderId[]

/**
 * Sliders that change more than the color of a pixel. The Effects amount scales them.
 */
export const GRADE_EFFECT_IDS = [
  'halation',
  'bloom',
  'grain',
  'dust',
  'weave',
  'flicker',
  'vignette',
  'soften',
  'edgeBlur',
  'distortion',
  'aberration',
] as const satisfies readonly GradeSliderId[]

/**
 * Hue sliders of the split tone, in degrees.
 */
export const GRADE_HUE = { min: 0, max: 360, step: 1 } as const

/**
 * Shared range of Strength, Effects and Match amount.
 */
export const GRADE_AMOUNT = AMOUNT

/**
 * Slider ids of one section, in panel order.
 */
export function gradeSlidersOf(section: GradeSection): GradeSliderId[] {
  return GRADE_SLIDER_IDS.filter((id) => {
    return GRADE_SLIDERS[id].section === section
  })
}

export function isMotionSlider(id: GradeSliderId): boolean {
  const slider: GradeSlider = GRADE_SLIDERS[id]

  return slider.isMotion === true
}
