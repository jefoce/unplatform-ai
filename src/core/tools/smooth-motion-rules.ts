import { SMOOTH_MOTION_MAX_FPS } from '../constants'
import { SMOOTH_MOTION_MODES } from './smooth-motion'

export type SmoothMotionMode = (typeof SMOOTH_MOTION_MODES)[number]

/**
 * Why a fast row stays disabled.
 */
const SMOOTH_MOTION_FPS_REASON = 'Over 120 fps'

export interface SmoothModeRules {
  factor: 2 | 4
  fpsFactor: number
  isAudioKept: boolean
  isSlow: boolean
}

export interface SmoothModeOption {
  mode: SmoothMotionMode
  enabled: boolean
  reason: string | null
  outputFps: number
}

export interface SmoothFpsParams {
  sourceFps: number
  mode: SmoothMotionMode
}

const MODE_RULES: Record<SmoothMotionMode, SmoothModeRules> = {
  '2x': { factor: 2, fpsFactor: 2, isAudioKept: true, isSlow: false },
  '4x': { factor: 4, fpsFactor: 4, isAudioKept: true, isSlow: false },
  slow: { factor: 2, fpsFactor: 1, isAudioKept: false, isSlow: true },
}

/**
 * Frame and rate rules for one mode.
 * The factor counts output frames per source frame.
 */
export function smoothModeRules(mode: SmoothMotionMode): SmoothModeRules {
  return MODE_RULES[mode]
}

/**
 * Output frame rate a mode produces from the source rate.
 */
export function smoothOutputFps(sourceFps: number, mode: SmoothMotionMode): number {
  return sourceFps * MODE_RULES[mode].fpsFactor
}

/**
 * True when a row would pass the 120 fps cap.
 */
export function isOverSmoothFps(params: SmoothFpsParams): boolean {
  const { sourceFps, mode } = params

  return smoothOutputFps(sourceFps, mode) > SMOOTH_MOTION_MAX_FPS
}

/**
 * Each mode with its enabled state, so the panel never repeats the cap.
 */
export function smoothModeOptions(sourceFps: number): SmoothModeOption[] {
  return SMOOTH_MOTION_MODES.map((mode) => {
    const isOver = isOverSmoothFps({ sourceFps, mode })
    let reason: string | null = null

    if (isOver) {
      reason = SMOOTH_MOTION_FPS_REASON
    }

    return {
      mode,
      enabled: !isOver,
      reason,
      outputFps: smoothOutputFps(sourceFps, mode),
    }
  })
}
