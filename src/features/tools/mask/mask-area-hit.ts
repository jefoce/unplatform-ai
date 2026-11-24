import { isNil } from 'lodash-es'

import { isInsideRect, maskPaintsAt } from './mask-area-geometry'
import { type MaskAreaItem, maskOfArea } from './mask-area-model'

interface FindAreaParams {
  areas: MaskAreaItem[]
  activeId: string | null
  activeMask: Uint8Array | null
  width: number
  height: number
  fractionX: number
  fractionY: number
}

/**
 * Area under a fraction point, rects first and brush masks by pixel.
 */
export function findAreaAt(params: FindAreaParams): string | null {
  const { areas, activeId, activeMask, width, height, fractionX, fractionY } = params

  for (const area of areas) {
    if (!isNil(area.rect) && isInsideRect({ rect: area.rect, fractionX, fractionY })) {
      return area.id
    }

    if (area.shape !== 'brush') {
      continue
    }

    let mask = activeMask

    if (area.id !== activeId) {
      mask = maskOfArea({ area, width, height })
    }

    if (!isNil(mask) && maskPaintsAt({ mask, width, height, fractionX, fractionY })) {
      return area.id
    }
  }

  return null
}
