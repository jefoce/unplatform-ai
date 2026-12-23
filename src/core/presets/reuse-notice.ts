import { isEmpty, isNil } from 'lodash-es'

import { formatEstimate, formatUsd } from '../pricing/format'
import { findImagePreset } from './image'
import { findPreset } from './index'
import type { ReuseModelResult } from './model-successors'
import { isReuseReason } from './reuse-price'

function titleOf(kind: 'image' | 'video', id: string): string {
  if (kind === 'image') {
    return findImagePreset(id)?.title ?? id
  }

  return findPreset(id)?.title ?? id
}

function isDeprecatedPreset(kind: 'image' | 'video', id: string): boolean {
  if (kind === 'image') {
    return findImagePreset(id)?.deprecated === true
  }

  return findPreset(id)?.deprecated === true
}

function swapText(result: ReuseModelResult, fromId: string): string {
  const previous = titleOf(result.kind, fromId)
  const next = titleOf(result.kind, result.presetId)
  const hasReason = isReuseReason(result.reason)
  const reason = hasReason ? result.reason : 'deprecated'

  if (reason === 'same-price') {
    return `Switched to ${next}, the newer version at the same price.`
  }

  if (reason === 'price-changed' && !isNil(result.priceUsd)) {
    let priceText = formatEstimate(result.priceUsd)

    if (result.isApproximate === false) {
      priceText = formatUsd(result.priceUsd)
    }

    return `${previous} was replaced by ${next}. The price changed to ${priceText}.`
  }

  return `${previous} is no longer offered. Switched to ${next}.`
}

/**
 * Toast text after the mask flow moves to the default mask-capable model.
 */
export function modelSwitchNotice(title: string): string {
  return `Switched to ${title}.`
}

/**
 * Toast text when a reuse moved to a newer model, with the changed options.
 * Returns null when the model did not change.
 */
export function reuseModelNotice(result: ReuseModelResult, fromId: string): string | null {
  const isSwapped = result.presetId !== fromId && isDeprecatedPreset(result.kind, fromId)

  if (!isSwapped) {
    if (isEmpty(result.changes)) {
      return null
    }

    return `${result.changes.join('. ')}.`
  }

  const base = swapText(result, fromId)

  if (isEmpty(result.changes)) {
    return base
  }

  return `${base} ${result.changes.join('. ')}.`
}
