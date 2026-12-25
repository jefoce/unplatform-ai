import type { PixelSize } from '../media/geometry'
import { EDGE_ANGLE, effectShare, type EffectValues, effectValues, glitchLevel } from './effects'
import { colorGrade } from './export-grade'
import { type LiveClip, liveMix, liveSteps } from './export-live'
import { clipEdges } from './export-motion'
import { seconds } from './export-text'
import { cornerStep, gradeCorners } from './grade-corners'
import { transitionPoses } from './movement-blur'
import { clipPeak, hasLine, settingText } from './setting-points'
import type { EditorClip } from './types'

export interface LookParams {
  live: LiveClip
  index: number
  size: PixelSize
  cubePath: string | null
  gradePath: string | null
}

type EffectNumber = Exclude<keyof EffectValues, 'isMirrored'>

function valuesOf(clip: EditorClip): EffectValues {
  return effectValues(clip.effects)
}

/** Strongest moment of every effect. It decides which filters the graph needs. */
function peakOf(params: LookParams): EffectValues {
  return valuesOf(clipPeak(params.live.clip))
}

function labels(params: LookParams, name: string): readonly [string, string, string] {
  const { index } = params

  return [`${name}a${index}`, `${name}b${index}`, `${name}c${index}`]
}

/** The filter has no blur of zero. */
const SIGMA_MIN = 0.01

function sigmaText(share: number, height: number): string {
  return seconds(Math.max(SIGMA_MIN, share * height))
}

function hasSplit(params: LookParams): boolean {
  const { clip, project } = params.live
  const { split, glitchSplit } = peakOf(params)
  const { inKind, outKind } = clipEdges(project, clip)

  return split + glitchSplit > 0 || inKind === 'glitch' || outKind === 'glitch'
}

/** Red and blue apart, from effects and from a glitch transition. */
function shiftSteps(params: LookParams): string[] {
  const { live, size } = params

  if (!hasSplit(params)) {
    return []
  }

  return liveSteps(live, {
    filter: 'rgbashift',
    fixed: 'edge=smear',
    isTimed: true,
    options: (clip, frame) => {
      const { split, glitchSplit } = valuesOf(clip)
      const [first, second] = transitionPoses(live.project, { clip, frame })
      const glitch = glitchSplit * glitchLevel(frame / live.fps)
      const pixels = Math.round((split + glitch + first.split + second.split) * size.width)

      return { rh: -pixels, bh: pixels }
    },
  })
}

/** Light around bright parts bleeds red, like on film. */
const HALATION_TINT = 'colorchannelmixer=rr=1:gg=0.35:bb=0.15'

/** Both halves show the left half. */
function mirrorSteps(params: LookParams): string[] {
  const { index } = params

  if (!peakOf(params).isMirrored) {
    return []
  }

  const half = 'crop=w=iw/2:h=ih:x=0:y=0'

  return [
    `split[ma${index}][mb${index}];[ma${index}]${half}[mc${index}];[mb${index}]${half},hflip[md${index}];[mc${index}][md${index}]xstack=inputs=2:layout=0_0|w0_0`,
  ]
}

function blurSigma(params: LookParams, key: EffectNumber) {
  return (clip: EditorClip): string => {
    return sigmaText(valuesOf(clip)[key], params.size.height)
  }
}

/** Sharp in the middle, soft at the edges. The vignette filter draws the mask. */
function edgeSteps(params: LookParams): string[] {
  const { live, index, size } = params

  if (peakOf(params).edgeSigma === 0) {
    return []
  }

  const sigma = blurSigma(params, 'edgeSigma')

  const blur = liveSteps(live, {
    filter: 'gblur',
    options: (clip) => {
      return { sigma: sigma(clip) }
    },
  })

  const mask = `color=c=white:s=${size.width}x${size.height}:r=10:d=0.1,format=rgb24,vignette=angle=${EDGE_ANGLE}:dither=0,format=gbrp`

  return [
    `split[ea${index}][eb${index}];[eb${index}]${blur.join(',')}[ec${index}];${mask}[em${index}];[ec${index}][ea${index}][em${index}]maskedmerge`,
  ]
}

/** Soft light over the picture, white for glow and red for halation. */
function lightSteps(params: LookParams): string[] {
  const { live, size } = params
  const peak = peakOf(params)
  const soft = `gblur=sigma=${seconds(peak.glowSigma * size.height)}`
  const steps: string[] = []

  if (peak.glowMix > 0) {
    steps.push(
      ...liveMix(live, {
        labels: labels(params, 'g'),
        copy: soft,
        mode: 'screen',
        amount: (clip) => {
          return valuesOf(clip).glowMix
        },
      }),
    )
  }

  if (peak.halation > 0) {
    steps.push(
      ...liveMix(live, {
        labels: labels(params, 'h'),
        copy: `${soft},${HALATION_TINT}`,
        mode: 'screen',
        amount: (clip) => {
          return valuesOf(clip).halation
        },
      }),
    )
  }

  return steps
}

/** This filter takes no commands, so a moving amount mixes in the strongest version. */
function sharpenSteps(params: LookParams): string[] {
  const { sharpen } = peakOf(params)
  const filter = `unsharp=lx=5:ly=5:la=${seconds(sharpen)}`

  if (sharpen === 0) {
    return []
  }

  if (!hasLine(params.live.clip, 'effect:sharpen')) {
    return [filter]
  }

  return liveMix(params.live, {
    labels: labels(params, 'x'),
    copy: filter,
    mode: 'normal',
    amount: (clip) => {
      return valuesOf(clip).sharpen / sharpen
    },
  })
}

function softSteps(params: LookParams): string[] {
  const { live, size } = params
  const peak = peakOf(params)
  const steps: string[] = []

  if (peak.pixelBlock > 0) {
    steps.push(
      ...liveSteps(live, {
        filter: 'pixelize',
        options: (clip) => {
          const share = valuesOf(clip).pixelBlock
          const block = Math.max(1 + Math.ceil(share), Math.round(share * size.height))

          return { w: block, h: block }
        },
      }),
    )
  }

  if (peak.blurSigma > 0) {
    const sigma = blurSigma(params, 'blurSigma')

    steps.push(
      ...liveSteps(live, {
        filter: 'gblur',
        options: (clip) => {
          return { sigma: sigma(clip), sigmaV: sigma(clip) }
        },
      }),
    )
  }

  if (peak.motionSigma > 0) {
    const sigma = blurSigma(params, 'motionSigma')

    steps.push(
      ...liveSteps(live, {
        filter: 'gblur',
        fixed: `sigmaV=${SIGMA_MIN}`,
        options: (clip) => {
          return { sigma: sigma(clip) }
        },
      }),
    )
  }

  return [...steps, ...edgeSteps(params), ...lightSteps(params), ...sharpenSteps(params)]
}

function vignetteStep(params: LookParams): string {
  const { clip, fps } = params.live
  const full = seconds(effectShare('vignette', 'vignetteAngle'))
  const amount = settingText(clip, { setting: 'effect:vignette', fps, time: 't' })

  if (hasLine(clip, 'effect:vignette')) {
    return `vignette=angle='${full}*(${amount})/100':eval=frame`
  }

  return `vignette=angle=${seconds(peakOf(params).vignetteAngle)}`
}

/** Color and effects of one clip. Runs on RGB, in the same order as the preview shader. */
export function lookSteps(params: LookParams): string[] {
  const { live, index, size, cubePath, gradePath } = params
  const peak = peakOf(params)

  const steps = [
    ...colorGrade({ live, index, cubePath, gradePath }),
    ...mirrorSteps(params),
    ...softSteps(params),
    ...shiftSteps(params),
  ]

  const corners = gradeCorners(live.clip.grade)

  if (corners !== 0) {
    steps.push(cornerStep({ corners, size, index }))
  }

  if (peak.vignetteAngle > 0) {
    steps.push(vignetteStep(params))
  }

  if (peak.scanlines > 0) {
    const gap = Math.max(3, Math.round(size.height / 180))

    steps.push(
      ...liveSteps(live, {
        filter: 'drawgrid',
        fixed: `w=0:h=${gap}:t=1`,
        options: (clip) => {
          return { c: `black@${seconds(valuesOf(clip).scanlines)}` }
        },
      }),
    )
  }

  return steps
}
