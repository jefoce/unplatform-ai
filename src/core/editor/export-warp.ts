import { isNil } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { effectValues } from './effects'
import { clipEdges, moveTexts } from './export-motion'
import { seconds } from './export-text'
import { clipPeak } from './setting-points'
import type { EditorClip, EditorProject } from './types'

const ZOOMING_IN = ['zoom', 'spin', 'zoom-blur']

/**
 * True for a movement the eye follows. It needs parts of a pixel: whole ones make a slow pan or
 * zoom jump. A slide is over in a moment, so it stays with the plain overlay.
 */
export function isWarped(project: EditorProject, clip: EditorClip): boolean {
  const { slowZoom, pulse, shake } = effectValues(clipPeak(clip).effects)
  const { inKind, outKind } = clipEdges(project, clip)

  return (
    clip.motion.length > 1 ||
    slowZoom + pulse + shake > 0 ||
    ZOOMING_IN.includes(inKind ?? '') ||
    outKind === 'zoom-blur'
  )
}

interface WarpParams {
  project: EditorProject
  clip: EditorClip

  /** The prepared picture, `detail` times larger than its place. */
  size: PixelSize
  detail: number

  /** Clip frame of the first picture. */
  fromFrame: number
}

/** Room around a picture, so the edge that is mixed in is see-through. */
const EDGE = 4

interface FrameSide {
  whole: number

  /** Free pixels before the picture. The filter wants an even number. */
  before: number

  /** Middle of the picture, counted from the first pixel. */
  middle: number
}

/** One side of the frame that is warped: the canvas or the picture, whichever is longer. */
function frameSide(canvas: number, picture: number): FrameSide {
  // Steps of four, so the frame sits on the canvas without a shift by one pixel.
  const extra = Math.max(EDGE, picture + EDGE - canvas)
  const whole = canvas + Math.ceil(extra / 4) * 4
  const before = Math.floor((whole - picture) / 4) * 2

  return { whole, before, middle: before + (picture - 1) / 2 }
}

/** Moves, turns and zooms a picture in steps of 1/256 pixel. The result is as large as the canvas or larger. */
export function warpSteps(params: WarpParams): string[] {
  const { project, clip, size, detail, fromFrame } = params
  const canvas = project.size
  const across = frameSide(canvas.width, size.width)
  const down = frameSide(canvas.height, size.height)
  const time = `((in-1+${fromFrame})/${project.fps})`
  const { x, y, zoom, turn } = moveTexts(project, { clip, time, detail })
  const toX = `${seconds((across.whole - canvas.width) / 2 - 0.5)}+${x}`
  const toY = `${seconds((down.whole - canvas.height) / 2 - 0.5)}+${y}`

  const corners = [
    [0, 0],
    [across.whole, 0],
    [0, down.whole],
    [across.whole, down.whole],
  ] as const

  const places = corners.flatMap(([cornerX, cornerY], index) => {
    const awayX = seconds(cornerX - across.middle)
    const awayY = seconds(cornerY - down.middle)
    let atX = `(${awayX})`
    let atY = `(${awayY})`

    if (!isNil(turn)) {
      atX = `((${awayX})*cos(${turn})-(${awayY})*sin(${turn}))`
      atY = `((${awayX})*sin(${turn})+(${awayY})*cos(${turn}))`
    }

    return [`x${index}='${toX}+${zoom}*${atX}'`, `y${index}='${toY}+${zoom}*${atY}'`]
  })

  return [
    `pad=${across.whole}:${down.whole}:${across.before}:${down.before}:color=black@0`,
    `perspective=${places.join(':')}:sense=destination:eval=frame:interpolation=cubic`,
  ]
}
