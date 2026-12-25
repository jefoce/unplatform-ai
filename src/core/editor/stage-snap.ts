import { isNil } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { motionAt } from './motion'
import { contentLayout } from './picture'
import { snapEdges } from './snapping'
import { isClipActive } from './timeline-math'
import type { ClipBox, EditorClip, EditorProject } from './types'

/** Places on both axes, as shares of the canvas or of a picture. */
export interface StageLines {
  x: number[]
  y: number[]
}

export const NO_LINES: StageLines = { x: [], y: [] }

/** Both edges and the middle. Everything on the player can stick to these. */
export const FRAME_LINES: StageLines = { x: [0, 0.5, 1], y: [0, 0.5, 1] }

interface Turned {
  size: PixelSize
  turn: number
}

/** Size of the upright box around something that is turned. */
export function uprightSize(params: Turned): PixelSize {
  const { size, turn } = params
  const angle = (turn * Math.PI) / 180
  const cos = Math.abs(Math.cos(angle))
  const sin = Math.abs(Math.sin(angle))

  return {
    width: size.width * cos + size.height * sin,
    height: size.width * sin + size.height * cos,
  }
}

interface ClipMoment {
  clip: EditorClip

  /** Clip frame. */
  frame: number
}

/** What a person sees of a clip on the canvas: its picture with movement and turn, not its box. */
export function shownBounds(project: EditorProject, at: ClipMoment): ClipBox {
  const { clip, frame } = at
  const { box } = clip
  const canvas = project.size
  const own = { width: box.width * canvas.width, height: box.height * canvas.height }
  const { size } = contentLayout(clip, { canvas, source: clip.sourceSize ?? own })
  const pose = motionAt(clip, frame)
  const upright = uprightSize({ size, turn: pose.turn })
  const width = (upright.width * pose.zoom) / canvas.width
  const height = (upright.height * pose.zoom) / canvas.height

  return {
    x: box.x + box.width / 2 + pose.x - width / 2,
    y: box.y + box.height / 2 + pose.y - height / 2,
    width,
    height,
  }
}

function linesOf(bounds: ClipBox): StageLines {
  const { x, y, width, height } = bounds

  return { x: [x, x + width / 2, x + width], y: [y, y + height / 2, y + height] }
}

/** Lines a clip sticks to: the canvas and every other clip that is seen at this moment. */
export function stageLines(project: EditorProject, at: ClipMoment): StageLines {
  const timelineFrame = at.clip.startFrame + at.frame

  const others = project.clips.filter((clip) => {
    return clip.id !== at.clip.id && clip.kind !== 'audio' && isClipActive(clip, timelineFrame)
  })

  const lines = others.map((clip) => {
    return linesOf(shownBounds(project, { clip, frame: timelineFrame - clip.startFrame }))
  })

  return {
    x: [
      ...FRAME_LINES.x,
      ...lines.flatMap((entry) => {
        return entry.x
      }),
    ],
    y: [
      ...FRAME_LINES.y,
      ...lines.flatMap((entry) => {
        return entry.y
      }),
    ],
  }
}

/** Distance within which an edge sticks, for both axes. */
interface Reach {
  x: number
  y: number
}

export interface SnapFrame {
  bounds: ClipBox
  lines: StageLines
  reach: Reach
}

/** Places closer than this are the same line. */
const SAME = 0.0005

function touched(own: number[], lines: number[]): number[] {
  const found = lines.filter((line) => {
    return own.some((place) => {
      return Math.abs(place - line) < SAME
    })
  })

  return [...new Set(found)]
}

/** Every line the bounds lie on. All of them are shown, also when only one was the reason. */
function guidesOf(bounds: ClipBox, lines: StageLines): StageLines {
  const own = linesOf(bounds)

  return { x: touched(own.x, lines.x), y: touched(own.y, lines.y) }
}

export interface SnappedMove {
  dx: number
  dy: number
  guides: StageLines
}

/** Smallest move that puts an edge or the middle on a line. Both axes stick on their own. */
export function snapMove(params: SnapFrame): SnappedMove {
  const { bounds, lines, reach } = params
  const own = linesOf(bounds)
  const { offset: dx } = snapEdges({ edges: own.x, targets: lines.x, tolerance: reach.x })
  const { offset: dy } = snapEdges({ edges: own.y, targets: lines.y, tolerance: reach.y })

  return {
    dx,
    dy,
    guides: guidesOf({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, lines),
  }
}

/** Bounds grown or shrunk around their middle. */
function scaled(bounds: ClipBox, scale: number): ClipBox {
  const width = bounds.width * scale
  const height = bounds.height * scale

  return {
    x: bounds.x + (bounds.width - width) / 2,
    y: bounds.y + (bounds.height - height) / 2,
    width,
    height,
  }
}

interface SnappedScale {
  scale: number
  guides: StageLines
}

interface AxisParams {
  middle: number
  length: number
  scale: number
  lines: number[]
  reach: number
}

interface ScaleHit {
  scale: number

  /** Way of the edge, as a share of the distance within which it sticks. */
  way: number
}

/** Sizes at which one of the two edges of an axis lies on a line. */
function axisHits(params: AxisParams): ScaleHit[] {
  const { middle, length, scale, lines, reach } = params
  const half = length / 2

  return lines.flatMap((line) => {
    const wanted = Math.abs(line - middle) / half
    const way = (Math.abs(wanted - scale) * half) / reach

    // The middle itself is no size.
    if (wanted < 0.01 || way > 1) {
      return []
    }

    return [{ scale: wanted, way }]
  })
}

/** Size that puts an edge on a line, while something grows around its middle. */
export function snapScale(params: SnapFrame, scale: number): SnappedScale {
  const { bounds, lines, reach } = params
  const { x, y, width, height } = bounds
  const across = { middle: x + width / 2, length: width, lines: lines.x, reach: reach.x, scale }
  const down = { middle: y + height / 2, length: height, lines: lines.y, reach: reach.y, scale }

  const [best] = [...axisHits(across), ...axisHits(down)].sort((a, b) => {
    return a.way - b.way
  })

  if (isNil(best)) {
    return { scale, guides: NO_LINES }
  }

  return { scale: best.scale, guides: guidesOf(scaled(bounds, best.scale), lines) }
}
