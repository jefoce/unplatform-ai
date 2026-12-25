export const LOOK_IDS = [
  'none',
  'cinematic',
  'warm',
  'cool',
  'vintage',
  'noir',
  'vivid',
  'y2k',
  'clean',
  'cozy',
] as const

export type LookId = (typeof LOOK_IDS)[number]

export type Rgb = readonly [number, number, number]

/**
 * One color step: `saturate(pow(rgb * gain + lift, gamma))`.
 * The preview shader and the export table both run this exact formula.
 */
export interface GradeStep {
  gain: Rgb
  lift: Rgb
  gamma: Rgb
  saturation: number
}

export interface ClipGrade {
  adjust: GradeStep
  look: GradeStep
  lookAmount: number
}

/** Slider values from -100 to 100. */
interface AdjustValues {
  brightness: number
  contrast: number
  saturation: number
  warmth: number
}

export interface GradeInput {
  look: LookId
  lookAmount: number
  adjust: AdjustValues
}

const FLAT: GradeStep = { gain: [1, 1, 1], lift: [0, 0, 0], gamma: [1, 1, 1], saturation: 1 }

export const LOOK_LABELS = {
  none: 'None',
  cinematic: 'Cinematic',
  warm: 'Warm',
  cool: 'Cool',
  vintage: 'Vintage',
  noir: 'Noir',
  vivid: 'Vivid',
  y2k: 'Y2K',
  clean: 'Clean',
  cozy: 'Cozy',
} satisfies Record<LookId, string>

const LOOK_STEPS = {
  none: FLAT,
  // Teal shadows, orange highlights
  cinematic: {
    gain: [1.14, 1, 0.84],
    lift: [-0.05, 0, 0.06],
    gamma: [1.08, 1.04, 1],
    saturation: 1.06,
  },
  warm: { gain: [1.09, 1.01, 0.86], lift: [0.01, 0, 0], gamma: [0.95, 1, 1.05], saturation: 1.06 },
  cool: { gain: [0.9, 1, 1.1], lift: [0, 0, 0.02], gamma: [1.05, 1, 0.95], saturation: 0.98 },
  // Lifted blacks, soft whites
  vintage: {
    gain: [0.86, 0.8, 0.68],
    lift: [0.1, 0.09, 0.12],
    gamma: [0.95, 1, 1.05],
    saturation: 0.72,
  },
  noir: { gain: [1.25, 1.25, 1.25], lift: [-0.12, -0.12, -0.12], gamma: [1, 1, 1], saturation: 0 },
  vivid: {
    gain: [1.1, 1.1, 1.1],
    lift: [-0.04, -0.04, -0.04],
    gamma: [0.97, 0.97, 0.97],
    saturation: 1.45,
  },
  // Cold flash with a pink tint
  y2k: {
    gain: [1.12, 1, 1.16],
    lift: [0.03, -0.01, 0.06],
    gamma: [0.9, 1, 0.86],
    saturation: 1.12,
  },
  clean: {
    gain: [1.04, 1.04, 1.05],
    lift: [0.02, 0.02, 0.025],
    gamma: [0.84, 0.84, 0.83],
    saturation: 0.92,
  },
  cozy: {
    gain: [1.02, 0.92, 0.76],
    lift: [0.05, 0.03, 0.02],
    gamma: [0.95, 1.02, 1.1],
    saturation: 0.9,
  },
} satisfies Record<LookId, GradeStep>

/** Turns the four sliders into one step. Contrast turns around mid gray. */
function adjustStep(adjust: AdjustValues): GradeStep {
  const contrast = 1 + (adjust.contrast / 100) * 0.6
  const base = 0.5 - 0.5 * contrast + (adjust.brightness / 100) * 0.35
  const warmth = (adjust.warmth / 100) * 0.18

  return {
    gain: [contrast * (1 + warmth), contrast, contrast * (1 - warmth)],
    lift: [base, base, base],
    gamma: [1, 1, 1],
    saturation: 1 + adjust.saturation / 100,
  }
}

export function clipGrade(input: GradeInput): ClipGrade {
  // The step of `none` changes nothing, so its amount does not matter.
  return {
    adjust: adjustStep(input.adjust),
    look: LOOK_STEPS[input.look],
    lookAmount: input.lookAmount / 100,
  }
}

export function isGradeNeutral(input: GradeInput): boolean {
  const { brightness, contrast, saturation, warmth } = input.adjust
  const hasLook = input.look !== 'none' && input.lookAmount > 0

  return !hasLook && brightness === 0 && contrast === 0 && saturation === 0 && warmth === 0
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function toneChannel(step: GradeStep, input: readonly [number, 0 | 1 | 2]): number {
  const [value, channel] = input

  return clamp01(value * step.gain[channel] + step.lift[channel]) ** step.gamma[channel]
}

function applyStep(step: GradeStep, rgb: Rgb): Rgb {
  const r = toneChannel(step, [rgb[0], 0])
  const g = toneChannel(step, [rgb[1], 1])
  const b = toneChannel(step, [rgb[2], 2])
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b

  return [
    clamp01(luma + (r - luma) * step.saturation),
    clamp01(luma + (g - luma) * step.saturation),
    clamp01(luma + (b - luma) * step.saturation),
  ]
}

export function gradeColor(grade: ClipGrade, rgb: Rgb): Rgb {
  const base = applyStep(grade.adjust, rgb)
  const look = applyStep(grade.look, base)
  const amount = grade.lookAmount

  return [
    base[0] + (look[0] - base[0]) * amount,
    base[1] + (look[1] - base[1]) * amount,
    base[2] + (look[2] - base[2]) * amount,
  ]
}

const CUBE_SIZE = 33

/** The grade as a `.cube` table for the ffmpeg `lut3d` filter. Red runs fastest. */
export function gradeCube(grade: ClipGrade): string {
  const lines = [`LUT_3D_SIZE ${CUBE_SIZE}`]
  const last = CUBE_SIZE - 1

  for (let index = 0; index < CUBE_SIZE ** 3; index += 1) {
    const r = index % CUBE_SIZE
    const g = Math.floor(index / CUBE_SIZE) % CUBE_SIZE
    const b = Math.floor(index / CUBE_SIZE ** 2)
    const color = gradeColor(grade, [r / last, g / last, b / last])

    lines.push(
      color
        .map((value) => {
          return value.toFixed(5)
        })
        .join(' '),
    )
  }

  return `${lines.join('\n')}\n`
}
