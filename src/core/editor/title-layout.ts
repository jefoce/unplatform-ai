import { isEmpty, isNil } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { clipPeak } from './setting-points'
import type { ClipTitle } from './title-schema'
import type { EditorClip, EditorProject } from './types'

/** Free space between the letters and the edge of the box. */
export const TITLE_PADDING = 0.12

/** Captions keep room for two lines, so the letters never change their size. */
const CUE_LINES = 2

/** Lengths at 100 percent, as shares of the letter size. */
export const TITLE_SCALE = {
  outline: 0.14,
  shadowBlur: 0.5,
  shadowDistance: 0.4,
  glow: 0.5,
  plate: 0.22,
  blur: 0.35,
  split: 0.12,
}

function lineCount(title: Pick<ClipTitle, 'cues' | 'text'>): number {
  if (!isEmpty(title.cues)) {
    return CUE_LINES
  }

  return title.text.split('\n').length
}

/** Box height as a multiple of the letter size. */
export function titleHeight(title: ClipTitle): number {
  return (lineCount(title) * title.leading) / 100 + TITLE_PADDING * 2
}

function hasMovement(title: ClipTitle): boolean {
  return title.moveIn !== 'none' || title.moveOut !== 'none' || title.loop !== 'none'
}

/** Room around the box for soft light, shadows and movement, as a share of the letter size. */
function titleBleed(title: ClipTitle): number {
  const { outline, shadow, shadowBlur, shadowDistance, glow, plate, blur, split } = title
  const isShadowOn = Number(shadow > 0)
  const distance = (shadowDistance / 100) * TITLE_SCALE.shadowDistance
  const soft = (shadowBlur / 100) * TITLE_SCALE.shadowBlur * 1.5

  return (
    0.1 +
    (outline / 100) * TITLE_SCALE.outline +
    Math.max(
      isShadowOn * (distance + soft),
      Math.min(1, glow / 25) * TITLE_SCALE.glow * 1.6,
      Math.min(1, plate) * TITLE_SCALE.plate,
    ) +
    (blur / 100) * TITLE_SCALE.blur * 2.5 +
    (split / 100) * TITLE_SCALE.split +
    Number(hasMovement(title)) * 0.7 +
    Number(title.wordStyle === 'plate') * 0.15
  )
}

/** Sizes of a title in canvas pixels. */
export interface TitlePlace {
  letter: number

  /** The box a person sees and moves. */
  box: PixelSize

  /** Extra room on every side of the drawn picture. */
  bleed: number
}

export function titlePlace(project: EditorProject, clip: EditorClip): TitlePlace {
  const { title } = clipPeak(clip)

  const box = {
    width: clip.box.width * project.size.width,
    height: clip.box.height * project.size.height,
  }

  if (isNil(title)) {
    return { box, bleed: 0, letter: 0 }
  }

  const letter = box.height / titleHeight(title)

  return { box, bleed: letter * titleBleed(title), letter }
}

/**
 * The clip as it is drawn. A title is larger than its box, so its shadow is not cut off.
 * The middle stays the same, and with it every zoom and turn.
 */
export function drawnClip(project: EditorProject, clip: EditorClip): EditorClip {
  if (clip.kind !== 'title') {
    return clip
  }

  const { bleed } = titlePlace(project, clip)
  const sideX = bleed / project.size.width
  const sideY = bleed / project.size.height
  const { x, y, width, height } = clip.box

  return {
    ...clip,
    fit: 'fit',
    box: { x: x - sideX, y: y - sideY, width: width + sideX * 2, height: height + sideY * 2 },
  }
}
