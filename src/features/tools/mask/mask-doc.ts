import { isNil } from 'lodash-es'

import type { MaskAreaItem } from './mask-area-model'

export interface MaskDocSnapshot {
  areas: MaskAreaItem[]
  masks: Uint8Array[]
  activeMask: Uint8Array | null
  activeId: string | null
}

function copyMask(mask: Uint8Array): Uint8Array {
  return mask.slice()
}

function copyArea(area: MaskAreaItem): MaskAreaItem {
  if (isNil(area.mask)) {
    return { ...area, mask: null }
  }

  return { ...area, mask: area.mask.slice() }
}

/**
 * Deep copy of the mask document for the discard guard.
 */
export interface SnapshotDocParams {
  areas: MaskAreaItem[]
  masks: Uint8Array[]
  activeMask: Uint8Array | null
  activeId: string | null
}

export function snapshotDoc(params: SnapshotDocParams): MaskDocSnapshot {
  const { areas, masks, activeMask, activeId } = params

  return {
    areas: areas.map(copyArea),
    masks: masks.map(copyMask),
    activeMask: copyActive(activeMask),
    activeId,
  }
}

function copyActive(mask: Uint8Array | null): Uint8Array | null {
  if (isNil(mask)) {
    return null
  }

  return copyMask(mask)
}

function sameBytes(left: Uint8Array | null, right: Uint8Array | null): boolean {
  if (isNil(left) || isNil(right)) {
    return left === right
  }

  if (left.length !== right.length) {
    return false
  }

  for (const [index, value] of left.entries()) {
    if (right[index] !== value) {
      return false
    }
  }

  return true
}

/**
 * True when both documents hold the same areas and pixels.
 */
export function isSameDoc(left: MaskDocSnapshot, right: MaskDocSnapshot): boolean {
  if (left.activeId !== right.activeId || left.areas.length !== right.areas.length) {
    return false
  }

  if (left.masks.length !== right.masks.length) {
    return false
  }

  if (!sameBytes(left.activeMask, right.activeMask)) {
    return false
  }

  const didAreasMatch = left.areas.every((area, index) => {
    const other = right.areas[index]

    if (isNil(other) || area.id !== other.id) {
      return false
    }

    return sameBytes(area.mask, other.mask)
  })

  if (!didAreasMatch) {
    return false
  }

  return left.masks.every((mask, index) => {
    const other = right.masks[index]

    if (isNil(other)) {
      return false
    }

    return sameBytes(mask, other)
  })
}
