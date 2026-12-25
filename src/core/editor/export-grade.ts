import { isNil } from 'lodash-es'

import { type LiveClip, liveMix, liveSteps } from './export-live'
import { filterPath, seconds } from './export-text'
import { clipGrade, type GradeStep, isGradeNeutral } from './looks'
import type { SettingId } from './setting-ids'
import { clipPeak, hasLine } from './setting-points'
import type { EditorClip } from './types'

const ADJUST_IDS = ['brightness', 'contrast', 'saturation', 'warmth'] as const
const GRADE_IDS: readonly SettingId[] = [...ADJUST_IDS, 'lookAmount']

/** A table file holds one look. Colors that move are computed for every frame instead. */
function hasMovingGrade(clip: EditorClip): boolean {
  return GRADE_IDS.some((id) => {
    return hasLine(clip, id)
  })
}

export function needsCube(clip: EditorClip): boolean {
  return clip.kind !== 'audio' && !hasMovingGrade(clip) && !isGradeNeutral(clip)
}

function toneText(step: GradeStep, channel: 0 | 1 | 2): string {
  const gain = seconds(step.gain[channel])
  const lift = seconds(step.lift[channel])
  const gamma = seconds(step.gamma[channel])

  return `maxval*pow(clip(val/maxval*${gain}+${lift},0,1),${gamma})`
}

const LUMA = { r: 0.2126, g: 0.7152, b: 0.0722 } as const

type Channel = keyof typeof LUMA

/** Saturation as a mix of the three colors. */
function saturationOptions(saturation: number): Record<string, string> {
  const part = (to: Channel, from: Channel): string => {
    return seconds(LUMA[from] * (1 - saturation) + Number(to === from) * saturation)
  }

  return {
    rr: part('r', 'r'),
    rg: part('r', 'g'),
    rb: part('r', 'b'),
    gr: part('g', 'r'),
    gg: part('g', 'g'),
    gb: part('g', 'b'),
    br: part('b', 'r'),
    bg: part('b', 'g'),
    bb: part('b', 'b'),
  }
}

/** The same formula as `applyStep` in `looks.ts`. */
function gradeSteps(live: LiveClip, stepOf: (clip: EditorClip) => GradeStep): string[] {
  return [
    ...liveSteps(live, {
      filter: 'lutrgb',
      options: (clip) => {
        const step = stepOf(clip)

        return { r: toneText(step, 0), g: toneText(step, 1), b: toneText(step, 2) }
      },
    }),
    ...liveSteps(live, {
      filter: 'colorchannelmixer',
      options: (clip) => {
        return saturationOptions(stepOf(clip).saturation)
      },
    }),
  ]
}

interface GradeParams {
  live: LiveClip
  index: number
  cubePath: string | null
  gradePath: string | null
}

/** The preview reads its table on the graphics chip, which mixes the eight nearest entries. */
function tableStep(file: string): string {
  return `lut3d=file='${filterPath(file)}':interp=trilinear`
}

/** Filter and color sliders: a table when they stay the same, live filters when they move. */
function styleSteps(params: GradeParams): string[] {
  const { live, index, cubePath } = params
  const { clip } = live

  if (!isNil(cubePath)) {
    return [tableStep(cubePath)]
  }

  if (!hasMovingGrade(clip)) {
    return []
  }

  const steps = gradeSteps(live, (entry) => {
    return clipGrade(entry).adjust
  })

  if (clip.look === 'none' || clipPeak(clip).lookAmount === 0) {
    return steps
  }

  const look = gradeSteps(live, (entry) => {
    return clipGrade(entry).look
  })

  return [
    ...steps,
    ...liveMix(live, {
      labels: [`ka${index}`, `kb${index}`, `kc${index}`],
      copy: look.join(','),
      mode: 'normal',
      amount: (entry) => {
        return entry.lookAmount / 100
      },
    }),
  ]
}

/** Every color step of a clip: the grade first, then its filter and sliders. */
export function colorGrade(params: GradeParams): string[] {
  const { gradePath } = params
  const steps = styleSteps(params)

  if (isNil(gradePath)) {
    return steps
  }

  return [tableStep(gradePath), ...steps]
}
