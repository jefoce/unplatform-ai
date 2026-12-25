import { type MediaPlan, type ModelPlan } from './plan-types'

/** Limits of the pack: 16 pictures, and masks only on the first 4 of them. */
const MAX_PICTURES = 16
const MAX_MASKED = 4

interface PictureUse {
  hasPicture: boolean
  hasMask: boolean
}

/** Which parts of a loaded picture the workflow really reads. */
function useOf(plan: ModelPlan, item: MediaPlan): PictureUse {
  const rule = item.flat.facts.loader

  const carried = plan.closure.edges
    .filter((edge) => {
      return edge.from.key === item.flat.key
    })
    .map((edge) => {
      return rule?.outputs[edge.slot]
    })

  const hasMask = carried.includes('mask')

  return { hasMask, hasPicture: !hasMask || carried.includes('image') }
}

/** Masked pictures first, then the others, then files that only give a mask. */
function rankOf(use: PictureUse): number {
  if (!use.hasPicture) {
    return 2
  }

  return Number(!use.hasMask)
}

/**
 * Pictures are numbered from the top of the canvas down. That order only changes when the pack
 * would refuse it: a picture read only for its mask leaves a gap, and masks need a low number.
 */
export function numberPictures(plan: ModelPlan): void {
  const pictures = plan.media
    .filter((item) => {
      return item.kind === 'image' && item.role === 'reference'
    })
    .map((item) => {
      return { item, use: useOf(plan, item) }
    })

  const isFine = pictures.every(({ use }, index) => {
    const next = pictures[index + 1]

    return (!use.hasMask || index < MAX_MASKED) && (use.hasPicture || next?.use.hasPicture !== true)
  })

  if (!isFine) {
    pictures.sort((left, right) => {
      return rankOf(left.use) - rankOf(right.use)
    })

    const others = plan.media.filter((item) => {
      return item.kind !== 'image' || item.role !== 'reference'
    })

    plan.media = [
      ...others,
      ...pictures.map(({ item }) => {
        return item
      }),
    ]
  }

  const last = pictures.findLastIndex(({ use }) => {
    return use.hasMask
  })

  if (last >= MAX_MASKED) {
    plan.blocked = `This part needs a mask on picture ${String(last + 1)}. Masks only work on the first ${String(MAX_MASKED)} pictures.`
  } else if (pictures.length > MAX_PICTURES) {
    plan.blocked = `This part needs ${String(pictures.length)} pictures. The app can send ${String(MAX_PICTURES)}.`
  }
}
