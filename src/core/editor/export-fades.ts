import { isNil, range } from 'lodash-es'

import { isOneOf } from '../guards'
import { type LiveClip, liveSteps } from './export-live'
import { type ClipEdges, clipEdges } from './export-motion'
import { seconds } from './export-text'
import { type BlurSigma, movementBlur, transitionPoses } from './movement-blur'
import { hasLine } from './setting-points'
import { type TransitionId, ZOOM_BLUR_CUT } from './transitions'
import type { EditorClip, EditorProject } from './types'

/** The filter has no blur of zero. */
const SIGMA_MIN = 0.01

/** Clip seconds in which something is blurred, as an ffmpeg test. */
function blurredTest(blurs: BlurSigma[], live: LiveClip): string {
  const isOn = blurs.map(({ blurX, blurY }) => {
    return blurX + blurY > 0
  })

  // Half a frame early, so rounding never moves an edge to the next frame.
  const secondsAt = (index: number): string => {
    return seconds((live.fromFrame + index - 0.5) / live.fps)
  }

  const starts = isOn.flatMap((isBlurred, index) => {
    const isStart = isBlurred && isOn[index - 1] !== true

    if (isStart) {
      return [index]
    }

    return []
  })

  return starts
    .map((start) => {
      const rest = isOn.indexOf(false, start)
      const isOpen = rest === -1
      const end = isOpen ? isOn.length : rest

      return `between(t,${secondsAt(start)},${secondsAt(end)})`
    })
    .join('+')
}

interface BlurParams {
  project: EditorProject
  live: LiveClip

  /** Height of the picture in pixels. */
  height: number
}

/** Blur of transitions and of the movement, frame by frame the same as in the preview. */
export function blurSteps(params: BlurParams): string[] {
  const { project, live, height } = params

  const blurAt = (clip: EditorClip, frame: number): BlurSigma => {
    const at = { clip, frame }
    const [first, second] = transitionPoses(project, at)
    const moving = movementBlur(project, at)

    return {
      blurX: Math.hypot(first.blurX, second.blurX, moving.blurX),
      blurY: Math.hypot(first.blurY, second.blurY, moving.blurY),
    }
  }

  const blurs = range(live.fromFrame, live.toFrame).map((frame) => {
    return blurAt(live.clip, frame)
  })

  const test = blurredTest(blurs, live)

  if (test === '') {
    return []
  }

  return liveSteps(live, {
    filter: 'gblur',
    isTimed: true,
    fixed: `enable='${test}'`,
    options: (clip, frame) => {
      const { blurX, blurY } = blurAt(clip, frame)

      return {
        sigma: seconds(Math.max(SIGMA_MIN, blurX * height)),
        sigmaV: seconds(Math.max(SIGMA_MIN, blurY * height)),
      }
    },
  })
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
