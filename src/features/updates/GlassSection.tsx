'use client'

import { GLASS_LEVELS, type GlassLevel, levelsForOs } from '@/core/glass'
import { isOneOf } from '@/core/guards'
import { selectGlassLevel, useGlassStore } from '@/lib/glass-store'
import { SegmentedTabs } from '@/ui/SegmentedTabs'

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
    useGlassStore.getState().setLevel(value)
  }
}

/**
 * Glass level picker.
 * Linux offers Light and Off only.
 */
export function GlassSection() {
  const level = useGlassStore(selectGlassLevel)

  const options = levelsForOs(isLinuxOs()).map((value) => {
    return { value, label: GLASS_LABELS[value] }
  })

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-fg">Glass</p>
      <SegmentedTabs options={options} value={level} onValueChange={handleGlassChange} size="sm" />
    </div>
  )
}
