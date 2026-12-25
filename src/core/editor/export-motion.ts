import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { PixelSize } from '../media/geometry'
import { glideText } from './easing'
import {
  type EffectId,
  effectShare,
  type EffectValues,
  effectValues,
  PULSE_PERIOD_SEC,
  PULSE_RISE,
  SHAKE_ROOM,
  SHAKE_X_RATE,
  SHAKE_Y_RATE,
} from './effects'
import { even, seconds } from './export-text'
import { hasPose, hasTurn, motionAt, motionText } from './motion'
import { clipPeak, hasLine, settingText } from './setting-points'
import { nextClip, transitionFrames } from './timeline-math'
import { SPIN_FROM, type TransitionId, ZOOM_BLUR_SCALE, ZOOM_FROM } from './transitions'
import type { EditorClip, EditorProject } from './types'
import type { LineClock } from './value-line'

/** Transitions at both ends of a clip. */
export interface ClipEdges {
  inKind: TransitionId | null
  inSec: number

  /** Transition at the clip end. It belongs to the next clip. */
  outKind: TransitionId | null
  outSec: number
  lengthSec: number
}

export function clipEdges(project: EditorProject, clip: EditorClip): ClipEdges {
  const next = nextClip(project, clip)
  const incoming = transitionFrames(project, clip)

  const edges: ClipEdges = {
    inKind: null,
    inSec: incoming / project.fps,
    outKind: null,
    outSec: 0,
    lengthSec: clip.durationFrames / project.fps,
  }

  if (incoming > 0) {
    edges.inKind = clip.transition
  }

  if (!isNil(next) && transitionFrames(project, next) > 0) {
    edges.outKind = next.transition
    edges.outSec = transitionFrames(project, next) / project.fps
  }

  return edges
}

/** Rest of the eased way, 1 at the start and 0 when the transition ends. */
function leftOver(time: string, inSec: number): string {
  return `pow(1-min((${time})/${seconds(inSec)},1),3)`
}

/** Share of the outgoing transition, 0 before it starts. */
function outShare(edges: ClipEdges, time: string): string {
  const from = seconds(edges.lengthSec - edges.outSec)

  return `max((${time}-${from})/${seconds(edges.outSec)},0)`
}

/** Rest of a gliding way, 1 at the start and 0 when the transition ends. */
function glideRest(time: string, inSec: number): string {
  return `(1-${glideText(`min((${time})/${seconds(inSec)},1)`)})`
}

interface MotionPlace {
  size: PixelSize

  /** The picture is this much larger than its place, so a zoom keeps its detail. */
  detail: number
}

interface TurnPlace extends LineClock {
  edges: ClipEdges
}

/** Angle from the clip's own movement and from a spin transition, in radians. */
function turnText(clip: EditorClip, at: TurnPlace): string {
  const { edges, fps, time } = at
  const parts: string[] = []

  if (hasTurn(clip)) {
    parts.push(`(${motionText({ clip, fps, key: 'turn', time })})*PI/180`)
  }

  if (edges.inKind === 'spin') {
    parts.push(`${seconds(SPIN_FROM)}*${glideRest(time, edges.inSec)}`)
  }

  return parts.join('+')
}

interface StrengthParams extends LineClock {
  id: keyof typeof MOVING
}

const MOVING = {
  shake: 'shake',
  'slow-zoom': 'slowZoom',
  pulse: 'pulse',
} as const satisfies Partial<Record<EffectId, keyof EffectValues>>

/** Strength of a moving effect as a number, or as an expression when it has points. */
function strengthText(clip: EditorClip, params: StrengthParams): string {
  const { id, fps, time } = params
  const key = MOVING[id]

  if (!hasLine(clip, `effect:${id}`)) {
    return seconds(effectValues(clip.effects)[key])
  }

  const amount = settingText(clip, { setting: `effect:${id}`, fps, time })

  return `(${seconds(effectShare(id, key) / 100)}*(${amount}))`
}

/** The same swell as `pulseZoom`. */
function pulseText(time: string): string {
  const share = `(mod(${time},${PULSE_PERIOD_SEC})/${PULSE_PERIOD_SEC})`
  const rise = glideText(`(${share}/${PULSE_RISE})`)
  const fall = glideText(`((${share}-${PULSE_RISE})/${1 - PULSE_RISE})`)

  return `if(lt(${share},${PULSE_RISE}),${rise},1-${fall})`
}

/** Everything that changes the size over time, as factors over `t`. */
function zoomFactors(clip: EditorClip, at: TurnPlace): string[] {
  const { edges, fps, time } = at
  const { slowZoom, pulse } = effectValues(clipPeak(clip).effects)
  const clock = { fps, time }
  const factors: string[] = []

  if (slowZoom > 0) {
    factors.push(
      `(1+${strengthText(clip, { id: 'slow-zoom', ...clock })}*${glideText(`(${time}/${seconds(edges.lengthSec)})`)})`,
    )
  }

  if (edges.inKind === 'zoom') {
    factors.push(`(1+${seconds(ZOOM_FROM - 1)}*${glideRest(time, edges.inSec)})`)
  }

  if (edges.inKind === 'zoom-blur') {
    factors.push(`(1+${seconds(ZOOM_BLUR_SCALE - 1)}*${leftOver(time, edges.inSec)})`)
  }

  if (edges.outKind === 'zoom-blur') {
    factors.push(`(1+${seconds(ZOOM_BLUR_SCALE - 1)}*pow(${outShare(edges, time)},3))`)
  }

  if (pulse > 0) {
    const strength = strengthText(clip, { id: 'pulse', ...clock })

    factors.push(`(1+${strength}*${pulseText(time)})`)
  }

  if (hasPose(clip)) {
    factors.push(`(${motionText({ clip, fps, key: 'zoom', time })})`)
  }

  return factors
}

/** Turn and size of a clip that rests. A single point is one pose for the whole clip. */
export function poseSteps(clip: EditorClip, at: MotionPlace): string[] {
  const { size, detail } = at
  const { zoom, turn } = motionAt(clip, 0)
  const scale = zoom / detail
  const steps: string[] = []
  let { width, height } = size

  if (turn !== 0) {
    const side = Math.ceil(Math.hypot(width, height) / 2) * 2

    steps.push(`rotate=a=${seconds((turn * Math.PI) / 180)}:ow=${side}:oh=${side}:c=black@0`)
    width = side
    height = side
  }

  if (scale !== 1) {
    steps.push(`scale=${even(width * scale)}:${even(height * scale)}:flags=bicubic`)
  }

  return steps
}

const HARD_CUTS = ['flash', 'glitch', 'light-leak'] as const

interface SlideParams {
  edges: ClipEdges
  time: string
  axis: 'left' | 'up'

  /** Length of the way in pixels. */
  way: number
}

/** Way of a clip that moves in or out, as an addition to its place. */
function slideOffset(params: SlideParams): string {
  const { edges, time, axis, way } = params
  const { inKind, outKind, inSec } = edges

  const gliding = ['slide', 'push', 'whip'].map((name) => {
    return `${name}-${axis}`
  })

  let offset = ''

  if (gliding.includes(inKind ?? '')) {
    offset += `+${way}*${glideRest(time, inSec)}`
  }

  // A slide covers the clip before, which stays where it is.
  if (gliding.slice(1).includes(outKind ?? '')) {
    offset += `-${way}*${glideText(outShare(edges, time))}`
  }

  return offset
}

interface MoveClock {
  clip: EditorClip

  /** Clip seconds as the filter sees them. */
  time: string
}

interface MiddleTexts {
  x: string
  y: string
}

/** Middle of the clip on the canvas, in pixels over time. */
function middleTexts(project: EditorProject, at: MoveClock): MiddleTexts {
  const { clip, time } = at
  const { fps, size } = project
  const edges = clipEdges(project, clip)
  const { shake } = effectValues(clipPeak(clip).effects)
  let x = seconds((clip.box.x + clip.box.width / 2) * size.width)
  let y = seconds((clip.box.y + clip.box.height / 2) * size.height)

  if (shake > 0) {
    const strength = strengthText(clip, { id: 'shake', fps, time })
    const reach = `${strength}*${seconds(clip.box.width * size.width)}`

    x += `+sin(${time}*${SHAKE_X_RATE})*${reach}`
    y += `+cos(${time}*${SHAKE_Y_RATE})*${reach}`
  }

  if (hasPose(clip)) {
    x += `+${size.width}*(${motionText({ clip, fps, key: 'x', time })})`
    y += `+${size.height}*(${motionText({ clip, fps, key: 'y', time })})`
  }

  x += slideOffset({ edges, time, way: size.width, axis: 'left' })
  y += slideOffset({ edges, time, way: size.height, axis: 'up' })

  return { x, y }
}

interface MoveParams extends MoveClock {
  detail: number
}

interface MoveTexts extends MiddleTexts {
  zoom: string

  /** Radians, or null when the clip never turns. */
  turn: string | null
}

/** The whole movement of a clip as expressions over its time. */
export function moveTexts(project: EditorProject, params: MoveParams): MoveTexts {
  const { clip, time, detail } = params
  const { fps } = project
  const place = { edges: clipEdges(project, clip), fps, time }
  const { shake } = effectValues(clipPeak(clip).effects)
  const factors = [seconds(1 / detail), ...zoomFactors(clip, place)]
  const turn = turnText(clip, place)
  const angle = turn === '' ? null : `(${turn})`

  if (shake > 0) {
    // Hides the edges while the picture shakes, see `shakeZoom`.
    factors.push(`(1+${SHAKE_ROOM}*${strengthText(clip, { id: 'shake', fps, time })})`)
  }

  return {
    ...middleTexts(project, { clip, time }),
    zoom: factors.join('*'),
    turn: angle,
  }
}

interface PlaceParams {
  clip: EditorClip

  /** The frame is as large as the canvas already and has the clip at its place. */
  isWarped: boolean
}

/** Overlay options: where the picture sits and when it shows. */
export function placeOptions(project: EditorProject, params: PlaceParams): string {
  const { clip, isWarped } = params
  const { fps } = project
  const edges = clipEdges(project, clip)
  const start = seconds(clip.startFrame / fps)
  let place = "x='(W-w)/2':y='(H-h)/2'"

  if (!isWarped) {
    const { x, y } = middleTexts(project, { clip, time: `(t-${start})` })

    place = `x='${x}-w/2':y='${y}-h/2'`
  }

  const isHardCut = isOneOf(HARD_CUTS, edges.inKind)
  let showFrom = clip.startFrame / fps

  if (isHardCut) {
    showFrom += edges.inSec / 2
  }

  // Half a frame early, so rounding never drops or repeats a frame.
  const from = seconds(showFrom - 0.5 / fps)
  const to = seconds((clip.startFrame + clip.durationFrames - 0.5) / fps)

  // A file can end some frames before its clip, when its sound is longer. Its last frame stays.
  return `${place}:eof_action=repeat:enable='between(t,${from},${to})'`
}
