'use client'

import { GLASS_LEVELS, type GlassLevel, levelsForOs } from '@/core/glass'
import { isOneOf } from '@/core/guards'
import { GLASS_FALLBACK_REASON, selectGlassLevel, useGlassStore } from '@/lib/glass-store'
import { SegmentedControl } from '@/ui/SegmentedControl'

const GLASS_LABELS = {
  full: 'Full',
  light: 'Light',
  off: 'Off',
} satisfies Record<GlassLevel, string>

function isLinuxOs(): boolean {
  if (typeof document === 'undefined') {
    return false
  }

  return document.documentElement.dataset.os === 'linux'
}

function handleGlassChange(value: string): void {
  if (isOneOf(GLASS_LEVELS, value)) {
    useGlassStore.getState().setPreviewLevel(value)
  }
}

/**
 * Glass level picker.
 * Linux offers Light and Off only.
 */
export function GlassSection() {
  const level = useGlassStore(selectGlassLevel)

  const isFallback = useGlassStore((state) => {
    return state.isFallback
  })

  const options = levelsForOs(isLinuxOs()).map((value) => {
    return { value, label: GLASS_LABELS[value] }
  })

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-fg">Glass</p>
      <SegmentedControl options={options} value={level} onChange={handleGlassChange} size="sm" />
      {isFallback && <p className="text-xxs text-fg-2">{GLASS_FALLBACK_REASON}</p>}
    </div>
  )
}
