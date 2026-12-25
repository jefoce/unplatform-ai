import { isEmpty, isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { PixelSize } from '../media/geometry'
import { glideText } from './easing'
import {
  type EffectId,
  effectShare,
  type EffectValues,
  effectValues,
  PULSE_FALL,
  PULSE_PERIOD_SEC,
  SHAKE_ROOM,
  SHAKE_X_RATE,
  SHAKE_Y_RATE,
} from './effects'
import { seconds } from './export-text'
import { hasPose, hasTurn, motionText } from './motion'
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
  edges: ClipEdges
  size: PixelSize
  fps: number

  /** The picture is this much larger than its place, so a zoom keeps its detail. */
  detail: number
}

type TurnPlace = Pick<MotionPlace, 'edges' | 'fps'>

/** Angle from the clip's own movement and from a spin transition, in radians. */
function turnText(clip: EditorClip, at: TurnPlace): string {
  const { edges, fps } = at
  const parts: string[] = []

  if (hasTurn(clip)) {
    parts.push(`(${motionText({ clip, fps, key: 'turn', time: 't' })})*PI/180`)
  }

  if (edges.inKind === 'spin') {
    parts.push(`${seconds(SPIN_FROM)}*${glideRest('t', edges.inSec)}`)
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

/** Everything that changes the size over time, as factors over `t`. */
function zoomFactors(clip: EditorClip, at: MotionPlace): string[] {
  const { edges, fps } = at
  const { slowZoom, pulse } = effectValues(clipPeak(clip).effects)
  const clock = { fps, time: 't' }
  const factors: string[] = []

  if (slowZoom > 0) {
    factors.push(
      `(1+${strengthText(clip, { id: 'slow-zoom', ...clock })}*t/${seconds(edges.lengthSec)})`,
    )
  }

  if (edges.inKind === 'zoom') {
    factors.push(`(1+${seconds(ZOOM_FROM - 1)}*${glideRest('t', edges.inSec)})`)
  }

  if (edges.inKind === 'zoom-blur') {
    factors.push(`(1+${seconds(ZOOM_BLUR_SCALE - 1)}*${leftOver('t', edges.inSec)})`)
  }

  if (edges.outKind === 'zoom-blur') {
    factors.push(`(1+${seconds(ZOOM_BLUR_SCALE - 1)}*pow(${outShare(edges, 't')},3))`)
  }

  if (pulse > 0) {
    const strength = strengthText(clip, { id: 'pulse', ...clock })

    factors.push(`(1+${strength}*exp(-${PULSE_FALL}*mod(t,${PULSE_PERIOD_SEC})))`)
  }

  if (hasPose(clip)) {
    factors.push(`(${motionText({ clip, fps, key: 'zoom', time: 't' })})`)
  }

  return factors
}

/** Rotation and zoom over time. The scale filter resizes every frame when it has to. */
export function motionSteps(clip: EditorClip, at: MotionPlace): string[] {
  const { edges, size, fps, detail } = at
  const { shake } = effectValues(clipPeak(clip).effects)
  const factors: string[] = []
  const steps: string[] = []
  let { width, height } = size

  if (edges.inKind === 'spin' || hasTurn(clip)) {
    const side = Math.ceil(Math.hypot(width, height) / 2) * 2
    const angle = turnText(clip, { edges, fps })

    steps.push(`rotate=a='${angle}':ow=${side}:oh=${side}:c=black@0`)
    width = side
    height = side
  }

  if (detail !== 1) {
    factors.push(seconds(1 / detail))
  }

  if (shake > 0) {
    // Hides the edges while the picture shakes, see `shakeZoom`.
    factors.push(`(1+${SHAKE_ROOM}*${strengthText(clip, { id: 'shake', fps, time: 't' })})`)
  }

  factors.push(...zoomFactors(clip, at))

  if (!isEmpty(factors)) {
    const zoom = factors.join('*')

    steps.push(
      `scale=w='2*round(${width}*${zoom}/2)':h='2*round(${height}*${zoom}/2)':eval=frame:flags=bicubic`,
    )
  }

  return steps
}

const HARD_CUTS = ['flash', 'glitch', 'light-leak'] as const

interface SlideParams {
  edges: ClipEdges
  time: string
  axis: 'left' | 'up'
}

/** Way of a clip that moves in or out, as an addition to its place. */
function slideOffset(params: SlideParams): string {
  const { edges, time, axis } = params
  const { inKind, outKind, inSec } = edges
  const edge = { left: 'W', up: 'H' }[axis]

  const gliding = ['slide', 'push', 'whip'].map((name) => {
    return `${name}-${axis}`
  })

  let offset = ''

  if (gliding.includes(inKind ?? '')) {
    offset += `+${edge}*${glideRest(time, inSec)}`
  }

  // A slide covers the clip before, which stays where it is.
  if (gliding.slice(1).includes(outKind ?? '')) {
    offset += `-${edge}*${glideText(outShare(edges, time))}`
  }

  return offset
}

/** Overlay options: where the picture sits and when it shows. */
export function placeOptions(project: EditorProject, clip: EditorClip): string {
  const { fps, size } = project
  const edges = clipEdges(project, clip)
  const { shake } = effectValues(clipPeak(clip).effects)
  const start = seconds(clip.startFrame / fps)
  const time = `(t-${start})`
  let x = seconds((clip.box.x + clip.box.width / 2) * size.width)
  let y = seconds((clip.box.y + clip.box.height / 2) * size.height)

  if (shake > 0) {
    const strength = strengthText(clip, { id: 'shake', fps, time })
    const reach = `${strength}*${seconds(clip.box.width * size.width)}`

    x += `+sin(${time}*${SHAKE_X_RATE})*${reach}`
    y += `+cos(${time}*${SHAKE_Y_RATE})*${reach}`
  }

  if (hasPose(clip)) {
    x += `+W*(${motionText({ clip, fps, key: 'x', time })})`
    y += `+H*(${motionText({ clip, fps, key: 'y', time })})`
  }

  x += slideOffset({ edges, time, axis: 'left' })
  y += slideOffset({ edges, time, axis: 'up' })

  const isHardCut = isOneOf(HARD_CUTS, edges.inKind)
  let showFrom = clip.startFrame / fps

  if (isHardCut) {
    showFrom += edges.inSec / 2
  }

  // Half a frame early, so rounding never drops or repeats a frame.
  const from = seconds(showFrom - 0.5 / fps)
  const to = seconds((clip.startFrame + clip.durationFrames - 0.5) / fps)

  return `x='${x}-w/2':y='${y}-h/2':eof_action=pass:enable='between(t,${from},${to})'`
}

/** Clip seconds during which a glitch transition runs. */
export function glitchTest(edges: ClipEdges): string | null {
  const tests: string[] = []

  if (edges.inKind === 'glitch') {
    tests.push(`lt(t,${seconds(edges.inSec)})`)
  }

  if (edges.outKind === 'glitch') {
    tests.push(`gte(t,${seconds(edges.lengthSec - edges.outSec)})`)
  }

  if (isEmpty(tests)) {
    return null
  }

  return tests.join('+')
}
