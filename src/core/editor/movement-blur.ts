import { isNil } from 'lodash-es'

import { motionAt } from './motion'
import { nextClip, transitionFrames } from './timeline-math'
import { incomingPose, outgoingPose, REST_POSE, type TransitionPose } from './transitions'
import type { EditorClip, EditorProject } from './types'

export interface ClipMoment {
  clip: EditorClip
  frame: number
}

/** Poses from the transitions at the start and at the end of a clip. */
export function transitionPoses(
  project: EditorProject,
  at: ClipMoment,
): [TransitionPose, TransitionPose] {
  const { clip, frame } = at
  const incoming = transitionFrames(project, clip)
  const next = nextClip(project, clip)
  let first = REST_POSE
  let second = REST_POSE

  if (incoming > 0 && frame < incoming) {
    first = incomingPose(clip.transition, Math.max(0, frame / incoming))
  }

  if (!isNil(next)) {
    const outgoing = transitionFrames(project, next)
    const outStart = clip.durationFrames - outgoing

    if (outgoing > 0 && frame >= outStart) {
      second = outgoingPose(next.transition, Math.min(1, (frame - outStart) / outgoing))
    }
  }

  return [first, second]
}

export interface BlurSigma {
  /** Gaussian sigma along both axes, share of the picture height. */
  blurX: number
  blurY: number
}

/** Exposure at full strength. A film camera at 24 pictures a second is open for half of this. */
const SHUTTER_SEC = 0.04

/** Sigma of a Gaussian that looks like an even streak of length one. */
const STREAK_SIGMA = 0.29

/** Zooms and turns move the edges more than the middle. This stands for an average spot. */
const SPOT_REACH = 0.3

/** Less than this can not be seen and would only cost time. */
const SIGMA_MIN = 0.0008

interface Place {
  x: number
  y: number
  scale: number
  turn: number
}

/** Where the clip is, in canvas heights and radians. */
function placeOf(project: EditorProject, at: ClipMoment): Place {
  const [first, second] = transitionPoses(project, at)
  const pose = motionAt(at.clip, at.frame)
  const ratio = project.size.width / project.size.height

  return {
    x: (pose.x + first.dx + second.dx) * ratio,
    y: pose.y + first.dy + second.dy,
    scale: pose.zoom * first.scale * second.scale,
    turn: (pose.turn * Math.PI) / 180 + first.rotation,
  }
}

function visible(sigma: number): number {
  if (sigma < SIGMA_MIN) {
    return 0
  }

  return sigma
}

/**
 * Streaks of a clip that moves, like a camera leaves them. They follow the speed, so a movement
 * starts and ends sharp. The preview and the export both read this.
 */
export function movementBlur(project: EditorProject, at: ClipMoment): BlurSigma {
  const { clip, frame } = at

  if (clip.motionBlur === 0) {
    return { blurX: 0, blurY: 0 }
  }

  const before = placeOf(project, { clip, frame: Math.max(0, frame - 0.5) })
  const after = placeOf(project, { clip, frame: Math.min(clip.durationFrames, frame + 0.5) })
  const strength = (clip.motionBlur / 100) * SHUTTER_SEC * STREAK_SIGMA * project.fps
  const share = strength / (clip.box.height * after.scale)

  const spin =
    (Math.abs(after.scale - before.scale) + Math.abs(after.turn - before.turn) * after.scale) *
    SPOT_REACH *
    clip.box.height

  return {
    blurX: visible(Math.hypot(after.x - before.x, spin) * share),
    blurY: visible(Math.hypot(after.y - before.y, spin) * share),
  }
}
