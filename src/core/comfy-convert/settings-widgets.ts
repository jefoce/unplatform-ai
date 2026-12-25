import { isNil } from 'lodash-es'

import { type ModelPlan } from './plan-types'

const IMAGE_LABELS = ['512', '768', '1K', '1.5K', '2K', '4K'] as const

const VIDEO_LABELS = ['480p', '720p', '1080p'] as const

const SHORT_SIDES: Record<string, number> = {
  '512': 512,
  '768': 768,
  '1K': 1024,
  '1.5K': 1536,
  '2K': 2048,
  '4K': 4096,
  '480p': 480,
  '720p': 720,
  '1080p': 1080,
}

const RATIOS = ['21:9', '16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'] as const

/** Largest first, so other sizes stay as safe as the saved one. */
const ALIGN_STEPS = [64, 32, 16, 8, 4, 2] as const

function closest<T extends string>(list: readonly T[], distance: (item: T) => number): T {
  return list.reduce((best, item) => {
    if (distance(item) < distance(best)) {
      return item
    }

    return best
  })
}

function ratioOf(text: string): number {
  const [across = 1, down = 1] = text.split(':').map(Number)

  return across / down
}

/** Offers sizes around the saved one. The saved size itself stays exact. */
export function settingsWidgets(model: ModelPlan): unknown[] {
  let resolutions = 'source'
  let ratios = 'source'
  let resolution = 'source'
  let ratio = 'source'
  let override = 'source source = 1024x1024'
  let align = 16

  if (!isNil(model.size)) {
    const { width, height } = model.size
    let labels: readonly string[] = IMAGE_LABELS.slice(0, 5)

    if (model.kind === 'video') {
      labels = VIDEO_LABELS
    }

    align =
      ALIGN_STEPS.find((step) => {
        return width % step === 0 && height % step === 0
      }) ?? 1

    const shape = width / height
    const short = Math.min(width, height)

    resolution = closest(labels, (label) => {
      return Math.abs((SHORT_SIDES[label] ?? 0) - short)
    })

    ratio = closest(RATIOS, (item) => {
      return Math.abs(Math.log(ratioOf(item) / shape))
    })

    resolutions = labels.join(',')
    ratios = RATIOS.join(',')
    override = `${resolution} ${ratio} = ${String(width)}x${String(height)}`
  }

  const { duration } = model
  const frames = model.length?.frames ?? { mod: 4, add: 1 }

  return [
    resolutions,
    ratios,
    resolution,
    ratio,
    align,
    override,
    duration.min,
    duration.max,
    duration.value,
    duration.step,
    model.fps,
    frames.mod,
    frames.add,
    4,
    // One run per result needs no batch input, so it works with every workflow.
    'runs',
    resolution,
    ratio,
    duration.value,
    1,
    0,
  ]
}
