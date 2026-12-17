import { isEqual, isNil } from 'lodash-es'

import type { MaskAreaItem } from './mask-area-model'

export interface MaskDocSnapshot {
  areas: MaskAreaItem[]
  masks: Uint8Array[]
  activeMask: Uint8Array | null
  activeId: string | null
  refs: string[]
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
  refs: string[]
}

export function snapshotDoc(params: SnapshotDocParams): MaskDocSnapshot {
  const { areas, masks, activeMask, activeId, refs } = params

  return {
    areas: areas.map(copyArea),
    masks: masks.map(copyMask),
    activeMask: copyActive(activeMask),
    activeId,
    refs: [...refs],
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

function sameArea(left: MaskAreaItem, right: MaskAreaItem): boolean {
  if (
    left.id !== right.id ||
    left.shape !== right.shape ||
    left.refId !== right.refId ||
    left.refVersionId !== right.refVersionId ||
    left.prompt !== right.prompt ||
    !isEqual(left.rect, right.rect)
  ) {
    return false
  }

  return sameBytes(left.mask, right.mask)
}

/**
 * True when both documents hold the same areas, text, refs and pixels.
 */
export function isSameDoc(left: MaskDocSnapshot, right: MaskDocSnapshot): boolean {
  if (left.activeId !== right.activeId || left.areas.length !== right.areas.length) {
    return false
  }

  if (!isEqual(left.refs, right.refs)) {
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

    if (isNil(other)) {
      return false
    }

    return sameArea(area, other)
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
