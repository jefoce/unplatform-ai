import { type EffectValues, effectValues, STROBE_ON_SEC, STROBE_PERIOD_SEC } from './effects'
import { type LiveClip, liveMix, liveSteps } from './export-live'
import { seconds } from './export-text'
import { clipPeak, hasLine } from './setting-points'
import type { EditorClip } from './types'

function valuesOf(clip: EditorClip): EffectValues {
  return effectValues(clip.effects)
}

/** This filter takes no commands, so a moving amount mixes in the strongest version. */
function grainSteps(live: LiveClip, index: number): string[] {
  const { grain } = valuesOf(clipPeak(live.clip))
  const filter = `noise=c0s=${grain}:c0f=t+u`

  if (grain === 0) {
    return []
  }

  if (!hasLine(live.clip, 'effect:grain') && !hasLine(live.clip, 'effect:vhs')) {
    return [filter]
  }

  return liveMix(live, {
    labels: [`na${index}`, `nb${index}`, `nc${index}`],
    copy: filter,
    mode: 'normal',
    amount: (clip) => {
      return valuesOf(clip).grain / grain
    },
  })
}

/** Where a bar waits while it has no height. A height of zero would mean the whole picture. */
const OUTSIDE = '2*ih'

interface Bar {
  height: string
  isHidden: boolean
}

function barOf(clip: EditorClip): Bar {
  const { bars } = valuesOf(clip)

  return { height: `ih*${seconds(Math.max(0.002, bars))}`, isHidden: bars === 0 }
}

/** Black bars above and below. */
function barSteps(live: LiveClip): string[] {
  const place = { filter: 'drawbox', fixed: 'x=0:w=iw:t=fill:c=black' }

  return [
    ...liveSteps(live, {
      ...place,
      options: (clip) => {
        const { height, isHidden } = barOf(clip)
        const y = isHidden ? OUTSIDE : '0'

        return { h: height, y }
      },
    }),
    ...liveSteps(live, {
      ...place,
      options: (clip) => {
        const { height, isHidden } = barOf(clip)
        const y = isHidden ? OUTSIDE : `ih-${height}`

        return { h: height, y }
      },
    }),
  ]
}

/** Grain, strobe and bars go on last, after the picture is back in YUV. */
export function finishSteps(live: LiveClip, index: number): string[] {
  const peak = valuesOf(clipPeak(live.clip))
  const steps = grainSteps(live, index)

  if (peak.strobe > 0) {
    steps.push(
      ...liveSteps(live, {
        filter: 'lutyuv',
        fixed: `enable='lt(mod(t,${STROBE_PERIOD_SEC}),${STROBE_ON_SEC})'`,
        // Not a box with a see-through color: that filter blends color four times per sample.
        options: (clip) => {
          const mix = seconds(valuesOf(clip).strobe)
          const color = `val+(128-val)*${mix}`

          return { y: `val+(235-val)*${mix}`, u: color, v: color }
        },
      }),
    )
  }

  if (peak.bars > 0) {
    steps.push(...barSteps(live))
  }

  return steps
}
