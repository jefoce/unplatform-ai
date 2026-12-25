import { isNil } from 'lodash-es'

import type { ClipMask } from '@/core/editor/clip-mask'
import {
  FRAME_LINES,
  NO_LINES,
  snapMove,
  type StageLines,
  uprightSize,
} from '@/core/editor/stage-snap'
import type { ClipBox } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import { type StageReach, stageReach } from './stage-reach'

/** Picture of the clip on the screen: `size` as it is laid out, `scale` the zoom of the player. */
export interface MaskPicture {
  size: PixelSize
  scale: number
}

function reachOf(picture: MaskPicture): StageReach | null {
  const { size, scale } = picture

  return stageReach({ width: size.width * scale, height: size.height * scale })
}

/** Upright box around the mask, in shares of the picture. Split and band have no ends. */
function maskBounds(mask: ClipMask, picture: PixelSize): ClipBox {
  const isOpen = mask.shape === 'split' || mask.shape === 'band'

  if (isOpen) {
    return { x: mask.x, y: mask.y, width: 0, height: 0 }
  }

  const size = { width: mask.width * picture.width, height: mask.height * picture.height }
  const upright = uprightSize({ size, turn: mask.turn })
  const width = upright.width / picture.width
  const height = upright.height / picture.height

  return { x: mask.x - width / 2, y: mask.y - height / 2, width, height }
}

interface SnappedMask {
  mask: ClipMask
  guides: StageLines
}

/** Puts the middle or an edge of a moved mask on the middle or an edge of its picture. */
export function snapMaskMove(mask: ClipMask, picture: MaskPicture): SnappedMask {
  const reach = reachOf(picture)

  if (isNil(reach)) {
    return { mask, guides: NO_LINES }
  }

  const { dx, dy, guides } = snapMove({
    bounds: maskBounds(mask, picture.size),
    lines: FRAME_LINES,
    reach,
  })

  return { mask: { ...mask, x: mask.x + dx, y: mask.y + dy }, guides }
}

interface SideParams {
  middle: number
  length: number
  reach: number
}

/** Length at which an end of the mask lies on the edge of the picture. */
function snapSide(params: SideParams): number {
  const { middle, length, reach } = params

  const wanted = [middle * 2, (1 - middle) * 2].find((full) => {
    return Math.abs(full - length) / 2 < reach
  })

  return wanted ?? length
}

/** Puts the edges of a sized mask on the edges of its picture. A turned mask has none that fit. */
export function snapMaskSize(mask: ClipMask, picture: MaskPicture): SnappedMask {
  const reach = reachOf(picture)

  if (mask.turn !== 0 || isNil(reach)) {
    return { mask, guides: NO_LINES }
  }

  const width = snapSide({ middle: mask.x, length: mask.width, reach: reach.x })
  const height = snapSide({ middle: mask.y, length: mask.height, reach: reach.y })
  const next = { ...mask, width, height }

  // Nothing moves here. It only finds the lines that are touched now.
  const { guides } = snapMove({
    bounds: maskBounds(next, picture.size),
    lines: FRAME_LINES,
    reach: { x: 0, y: 0 },
  })

  return { mask: next, guides }
}
