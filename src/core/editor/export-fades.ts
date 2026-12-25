import { isNil, range } from 'lodash-es'

import { yuvOf } from './colors'
import { type LiveClip, liveSteps } from './export-live'
import { clipEdges } from './export-motion'
import { seconds } from './export-text'
import { type BlurSigma, movementBlur, transitionPoses } from './movement-blur'
import { fadeAlpha } from './picture'
import { hasLine } from './setting-points'
import type { EditorClip } from './types'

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
  live: LiveClip

  /** Height of the picture in pixels. */
  height: number
}

/** Blur of transitions and of the movement, frame by frame the same as in the preview. */
export function blurSteps(params: BlurParams): string[] {
  const { live, height } = params
  const { project } = live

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

function hasFade(live: LiveClip): boolean {
  const { clip, project } = live
  const { inKind, outKind } = clipEdges(project, clip)

  return (
    clip.fadeInFrames + clip.fadeOutFrames > 0 ||
    clip.opacity < 100 ||
    hasLine(clip, 'opacity') ||
    !isNil(inKind) ||
    outKind === 'dip'
  )
}

/** Everything that makes a clip see-through: its fades, its transitions and its opacity. */
export function alphaSteps(live: LiveClip): string[] {
  if (!hasFade(live)) {
    return []
  }

  return liveSteps(live, {
    filter: 'lutyuv',
    isTimed: true,
    options: (clip, frame) => {
      const [first, second] = transitionPoses(live.project, { clip, frame })
      const alpha = fadeAlpha(clip, frame) * first.alpha * second.alpha * (clip.opacity / 100)

      return { a: `val*${seconds(alpha)}` }
    },
  })
}

const LIGHTS = { white: yuvOf('#ffffff'), warm: yuvOf('#ffb861') }

/** Light a transition fades through. It runs before the picture gets an alpha plane. */
export function flashSteps(live: LiveClip): string[] {
  const { inKind, outKind } = clipEdges(live.project, live.clip)

  const kind = [inKind, outKind].find((entry) => {
    return entry === 'flash' || entry === 'light-leak'
  })

  if (isNil(kind)) {
    return []
  }

  return liveSteps(live, {
    filter: 'lutyuv',
    isTimed: true,
    options: (clip, frame) => {
      const [first, second] = transitionPoses(live.project, { clip, frame })
      const isWarm = first.isWarm || second.isWarm
      const light = isWarm ? LIGHTS.warm : LIGHTS.white
      const share = seconds(Math.max(first.flash, second.flash))

      return {
        y: `val+(${light.y}-val)*${share}`,
        u: `val+(${light.u}-val)*${share}`,
        v: `val+(${light.v}-val)*${share}`,
      }
    },
  })
}
