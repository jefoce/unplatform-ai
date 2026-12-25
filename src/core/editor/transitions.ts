export const TRANSITION_IDS = [
  'dissolve',
  'dip',
  'flash',
  'slide-left',
  'slide-up',
  'zoom',
  'spin',
  'glitch',
  'blur',
  'zoom-blur',
  'whip-left',
  'whip-up',
  'push-left',
  'light-leak',
] as const

export type TransitionId = (typeof TRANSITION_IDS)[number]

export const TRANSITION_LABELS = {
  dissolve: 'Dissolve',
  dip: 'Dip to black',
  flash: 'Flash',
  'slide-left': 'Slide left',
  'slide-up': 'Slide up',
  zoom: 'Zoom',
  spin: 'Spin',
  glitch: 'Glitch',
  blur: 'Blur',
  'zoom-blur': 'Zoom blur',
  'whip-left': 'Whip left',
  'whip-up': 'Whip up',
  'push-left': 'Push left',
  'light-leak': 'Light leak',
} satisfies Record<TransitionId, string>

/** Start size of an incoming clip in a zoom. */
export const ZOOM_FROM = 1.6

/** Start angle of an incoming clip in a spin, in radians. */
export const SPIN_FROM = -Math.PI / 2

/** Red and blue shift while a glitch transition runs, share of the picture width. */
export const GLITCH_SPLIT = 0.03

/** Strongest blur of a blur dissolve and a zoom blur, share of the picture height. */
const BLUR_SIGMA = 0.045
const ZOOM_BLUR_SIGMA = 0.02

/** Streak of a whip at its fastest moment, share of the picture height. */
const WHIP_SIGMA = 0.09

/** Size both clips reach in the middle of a zoom blur. */
export const ZOOM_BLUR_SCALE = 1.5

/** The part of a zoom blur in which one clip replaces the other. */
export const ZOOM_BLUR_CUT = [0.3, 0.7] as const

/** What a transition does to one of its two clips at one moment. */
export interface TransitionPose {
  alpha: number

  /** Offset in canvas widths and heights. */
  dx: number
  dy: number
  scale: number
  rotation: number

  /** Share of light mixed in. */
  flash: number

  /** The light is warm instead of white. */
  isWarm: boolean

  /** Gaussian sigma along both axes, share of the picture height. */
  blurX: number
  blurY: number
  split: number
}

export const REST_POSE: TransitionPose = {
  alpha: 1,
  dx: 0,
  dy: 0,
  scale: 1,
  rotation: 0,
  flash: 0,
  isWarm: false,
  blurX: 0,
  blurY: 0,
  split: 0,
}

/** Fast start, soft landing. */
function easeOut(progress: number): number {
  return 1 - (1 - progress) ** 3
}

/** Slow, fast, slow. Both clips of a whip share it, so they stay glued together. */
function easeInOut(progress: number): number {
  if (progress < 0.5) {
    return 4 * progress ** 3
  }

  return 1 - (2 - 2 * progress) ** 3 / 2
}

function evenBlur(sigma: number): Pick<TransitionPose, 'blurX' | 'blurY'> {
  return { blurX: sigma, blurY: sigma }
}

function whipBlur(progress: number): number {
  return Math.sin(Math.PI * progress) * WHIP_SIGMA
}

function zoomCut(progress: number): number {
  const [from, to] = ZOOM_BLUR_CUT

  return Math.min(1, Math.max(0, (progress - from) / (to - from)))
}

type PoseChange = (progress: number) => Partial<TransitionPose>

function secondHalf(progress: number): number {
  return Math.max(0, progress * 2 - 1)
}

function firstHalf(progress: number): number {
  return Math.min(1, progress * 2)
}

function afterCut(progress: number): number {
  return Number(progress >= 0.5)
}

/** What the clip that comes in does. */
const INCOMING: Record<TransitionId, PoseChange> = {
  dissolve: (progress) => {
    return { alpha: progress }
  },
  dip: (progress) => {
    return { alpha: secondHalf(progress) }
  },
  flash: (progress) => {
    return { alpha: afterCut(progress), flash: 1 - secondHalf(progress) }
  },
  'slide-left': (progress) => {
    return { dx: 1 - easeOut(progress) }
  },
  'slide-up': (progress) => {
    return { dy: 1 - easeOut(progress) }
  },
  zoom: (progress) => {
    return { alpha: progress, scale: 1 + (ZOOM_FROM - 1) * (1 - easeOut(progress)) }
  },
  spin: (progress) => {
    return { alpha: progress, rotation: SPIN_FROM * (1 - easeOut(progress)) }
  },
  glitch: (progress) => {
    return { alpha: afterCut(progress), split: GLITCH_SPLIT }
  },
  blur: (progress) => {
    return { alpha: progress, ...evenBlur(BLUR_SIGMA * (1 - progress)) }
  },
  'zoom-blur': (progress) => {
    return {
      ...evenBlur(ZOOM_BLUR_SIGMA * (1 - progress)),
      alpha: zoomCut(progress),
      scale: 1 + (ZOOM_BLUR_SCALE - 1) * (1 - easeOut(progress)),
    }
  },
  'whip-left': (progress) => {
    return { dx: 1 - easeInOut(progress), blurX: whipBlur(progress) }
  },
  'whip-up': (progress) => {
    return { dy: 1 - easeInOut(progress), blurY: whipBlur(progress) }
  },
  'push-left': (progress) => {
    return { dx: 1 - easeOut(progress) }
  },
  'light-leak': (progress) => {
    return { alpha: afterCut(progress), flash: 1 - secondHalf(progress), isWarm: true }
  },
}

/** What the clip that goes out does. It stays put unless the transition needs both. */
const OUTGOING: Partial<Record<TransitionId, PoseChange>> = {
  dip: (progress) => {
    return { alpha: 1 - firstHalf(progress) }
  },
  flash: (progress) => {
    return { flash: firstHalf(progress) }
  },
  'light-leak': (progress) => {
    return { flash: firstHalf(progress), isWarm: true }
  },
  glitch: () => {
    return { split: GLITCH_SPLIT }
  },
  blur: (progress) => {
    return evenBlur(BLUR_SIGMA * progress)
  },
  'zoom-blur': (progress) => {
    return {
      ...evenBlur(ZOOM_BLUR_SIGMA * progress),
      scale: 1 + (ZOOM_BLUR_SCALE - 1) * progress ** 3,
    }
  },
  'whip-left': (progress) => {
    return { dx: -easeInOut(progress), blurX: whipBlur(progress) }
  },
  'whip-up': (progress) => {
    return { dy: -easeInOut(progress), blurY: whipBlur(progress) }
  },
  'push-left': (progress) => {
    return { dx: -easeOut(progress) }
  },
}

/** Pose of the clip that comes in. Progress runs from 0 to 1. */
export function incomingPose(kind: TransitionId, progress: number): TransitionPose {
  return { ...REST_POSE, ...INCOMING[kind](progress) }
}

/** Pose of the clip that goes out. */
export function outgoingPose(kind: TransitionId, progress: number): TransitionPose {
  return { ...REST_POSE, ...OUTGOING[kind]?.(progress) }
}
