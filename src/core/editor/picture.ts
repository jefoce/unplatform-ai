import { isNil } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import {
  type EffectValues,
  effectValues,
  isGlitchOn,
  isStrobeOn,
  pulseZoom,
  SHAKE_X_RATE,
  SHAKE_Y_RATE,
  shakeZoom,
} from './effects'
import { fadeShare } from './gain'
import { motionAt } from './motion'
import { nextClip, transitionFrames } from './timeline-math'
import { incomingPose, outgoingPose, REST_POSE, type TransitionPose } from './transitions'
import type { EditorClip, EditorProject } from './types'

export interface ClipPicture {
  alpha: number

  /** Center of the picture, in canvas fractions. */
  centerX: number
  centerY: number
  scale: number
  rotation: number
  flash: number
  isWarm: boolean
  blurX: number
  blurY: number
  split: number
  values: EffectValues
}

/** Fade of the clip itself, without transitions. */
function fadeAlpha(clip: EditorClip, frame: number): number {
  const left = clip.durationFrames - frame

  return fadeShare(frame, clip.fadeInFrames) * fadeShare(left, clip.fadeOutFrames)
}

interface ClipMoment {
  clip: EditorClip
  frame: number
}

function posesAt(project: EditorProject, at: ClipMoment): [TransitionPose, TransitionPose] {
  const { clip, frame } = at
  const incoming = transitionFrames(project, clip)
  const next = nextClip(project, clip)
  let first = REST_POSE
  let second = REST_POSE

  if (incoming > 0 && frame < incoming) {
    first = incomingPose(clip.transition, frame / incoming)
  }

  if (!isNil(next)) {
    const outgoing = transitionFrames(project, next)
    const outStart = clip.durationFrames - outgoing

    if (outgoing > 0 && frame >= outStart) {
      second = outgoingPose(next.transition, (frame - outStart) / outgoing)
    }
  }

  return [first, second]
}

/** Everything the preview needs to draw one clip at a clip frame. The export runs the same math. */
export function clipPicture(project: EditorProject, at: ClipMoment): ClipPicture {
  const { clip, frame } = at
  const [first, second] = posesAt(project, at)
  const values = effectValues(clip.effects)
  const clipSec = frame / project.fps
  const progress = frame / clip.durationFrames
  const glitch = Number(isGlitchOn(clipSec)) * values.glitchSplit
  const strobe = Number(isStrobeOn(clipSec)) * values.strobe

  const zoom =
    shakeZoom(values.shake) * (1 + values.slowZoom * progress) * pulseZoom(values.pulse, clipSec)

  const pose = motionAt(clip, frame)
  const width = clip.box.width
  const shakeY = (values.shake * width * project.size.width) / project.size.height

  return {
    alpha: fadeAlpha(clip, frame) * first.alpha * second.alpha * (clip.opacity / 100),
    centerX:
      clip.box.x +
      width / 2 +
      pose.x +
      first.dx +
      second.dx +
      Math.sin(clipSec * SHAKE_X_RATE) * values.shake * width,
    centerY:
      clip.box.y +
      clip.box.height / 2 +
      pose.y +
      first.dy +
      second.dy +
      Math.cos(clipSec * SHAKE_Y_RATE) * shakeY,
    scale: zoom * pose.zoom * first.scale * second.scale,
    rotation: first.rotation + (pose.turn * Math.PI) / 180,
    flash: Math.max(first.flash, second.flash, strobe),
    isWarm: first.isWarm || second.isWarm,
    blurX: Math.hypot(values.blurSigma, values.motionSigma, first.blurX, second.blurX),
    blurY: Math.hypot(values.blurSigma, first.blurY, second.blurY),
    split: values.split + glitch + first.split + second.split,
    values,
  }
}

/** `size` is the drawn picture in canvas pixels, before animation. */
export interface ContentLayout {
  size: PixelSize

  /** Used part of the source, in fractions. Only `fill` cuts. */
  crop: PixelSize
}

export interface LayoutSizes {
  canvas: PixelSize
  source: PixelSize
}

/** Picture size inside its box. */
export function contentLayout(clip: EditorClip, sizes: LayoutSizes): ContentLayout {
  const { canvas, source } = sizes
  const boxWidth = clip.box.width * canvas.width
  const boxHeight = clip.box.height * canvas.height
  const scaleX = boxWidth / source.width
  const scaleY = boxHeight / source.height

  if (clip.fit === 'fill') {
    const cover = Math.max(scaleX, scaleY)

    return {
      size: { width: boxWidth, height: boxHeight },
      crop: { width: scaleX / cover, height: scaleY / cover },
    }
  }

  const contain = Math.min(scaleX, scaleY)

  return {
    size: { width: source.width * contain, height: source.height * contain },
    crop: { width: 1, height: 1 },
  }
}

/** True when the open part around a picture gets its own fill. */
export function hasBars(clip: EditorClip): boolean {
  return clip.fit === 'blur' || clip.fit === 'color'
}

/** Blur of the copy in the bars, share of the box height. */
export function barSigma(clip: EditorClip): number {
  return clip.barBlur * 0.001
}
