import { isNil, range } from 'lodash-es'

import { isOneOf } from '../guards'
import { type LiveClip, liveSteps } from './export-live'
import { type ClipEdges, clipEdges } from './export-motion'
import { seconds } from './export-text'
import { hasLine } from './setting-points'
import {
  incomingPose,
  outgoingPose,
  type TransitionId,
  type TransitionPose,
  ZOOM_BLUR_CUT,
} from './transitions'
import type { EditorProject } from './types'

/** Blur changes in this many steps over a transition. The filter takes no formula. */
const BLUR_STEPS = 8

interface BlurRamp {
  fromSec: number
  lengthSec: number
  poseAt: (progress: number) => TransitionPose
}

function blurRamp(ramp: BlurRamp, height: number): string[] {
  const { fromSec, lengthSec, poseAt } = ramp

  return range(BLUR_STEPS).flatMap((step) => {
    const { blurX, blurY } = poseAt((step + 0.5) / BLUR_STEPS)
    const from = fromSec + (lengthSec * step) / BLUR_STEPS
    const to = from + lengthSec / BLUR_STEPS

    if (blurX + blurY === 0) {
      return []
    }

    const sigma = `sigma=${seconds(Math.max(blurX * height, 0.01))}:sigmaV=${seconds(Math.max(blurY * height, 0.01))}`

    return [`gblur=${sigma}:enable='gte(t,${seconds(from)})*lt(t,${seconds(to)})'`]
  })
}

/** Blur that belongs to the transitions of a clip. */
export function blurSteps(edges: ClipEdges, height: number): string[] {
  const { inKind, outKind, inSec, outSec, lengthSec } = edges
  const steps: string[] = []

  if (!isNil(inKind)) {
    const poseAt = (progress: number) => {
      return incomingPose(inKind, progress)
    }

    steps.push(...blurRamp({ fromSec: 0, lengthSec: inSec, poseAt }, height))
  }

  if (!isNil(outKind)) {
    const poseAt = (progress: number) => {
      return outgoingPose(outKind, progress)
    }

    steps.push(...blurRamp({ fromSec: lengthSec - outSec, lengthSec: outSec, poseAt }, height))
  }

  return steps
}

interface FadeParams {
  isIn: boolean
  startSec: number
  lengthSec: number
}

function alphaFade(params: FadeParams): string {
  const kind = params.isIn ? 'in' : 'out'

  return `fade=t=${kind}:st=${seconds(params.startSec)}:d=${seconds(params.lengthSec)}:alpha=1`
}

/** Clips that come in with one even fade. */
const FULL_FADES = ['dissolve', 'zoom', 'spin', 'blur'] as const

function incomingFades(edges: ClipEdges): string[] {
  const { inKind, inSec } = edges

  if (isOneOf(FULL_FADES, inKind)) {
    return [alphaFade({ isIn: true, startSec: 0, lengthSec: inSec })]
  }

  if (inKind === 'zoom-blur') {
    const [from, to] = ZOOM_BLUR_CUT

    return [alphaFade({ isIn: true, startSec: inSec * from, lengthSec: inSec * (to - from) })]
  }

  if (inKind === 'dip') {
    return [alphaFade({ isIn: true, startSec: inSec / 2, lengthSec: inSec / 2 })]
  }

  return []
}

/** Fades that make a clip see-through: its own, its transitions and its opacity. */
export function alphaSteps(project: EditorProject, live: LiveClip): string[] {
  const { clip, fps } = live
  const edges = clipEdges(project, clip)
  const steps = incomingFades(edges)

  if (clip.fadeInFrames > 0) {
    steps.push(alphaFade({ isIn: true, startSec: 0, lengthSec: clip.fadeInFrames / fps }))
  }

  if (clip.fadeOutFrames > 0) {
    const lengthSec = clip.fadeOutFrames / fps

    steps.push(alphaFade({ isIn: false, startSec: edges.lengthSec - lengthSec, lengthSec }))
  }

  if (edges.outKind === 'dip') {
    const startSec = edges.lengthSec - edges.outSec

    steps.push(alphaFade({ isIn: false, startSec, lengthSec: edges.outSec / 2 }))
  }

  if (clip.opacity < 100 || hasLine(clip, 'opacity')) {
    steps.push(
      ...liveSteps(live, {
        filter: 'lutyuv',
        options: (entry) => {
          return { a: `val*${seconds(entry.opacity / 100)}` }
        },
      }),
    )
  }

  return steps
}

const LIGHT_COLORS = { flash: 'white', 'light-leak': '0xFFB861' } as const

function lightOf(kind: TransitionId | null): string | null {
  if (kind === 'flash' || kind === 'light-leak') {
    return LIGHT_COLORS[kind]
  }

  return null
}

/** Fades from and to a light. They run before the picture gets an alpha plane. */
export function flashSteps(edges: ClipEdges): string[] {
  const steps: string[] = []

  const lightIn = lightOf(edges.inKind)
  const lightOut = lightOf(edges.outKind)

  if (!isNil(lightIn)) {
    const half = seconds(edges.inSec / 2)

    steps.push(`fade=t=in:st=${half}:d=${half}:color=${lightIn}`)
  }

  if (!isNil(lightOut)) {
    const from = seconds(edges.lengthSec - edges.outSec)

    steps.push(`fade=t=out:st=${from}:d=${seconds(edges.outSec / 2)}:color=${lightOut}`)
  }

  return steps
}
