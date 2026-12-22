'use client'

import { cn } from '@/lib/cn'

import { AspectRatioPopover } from '../options/AspectRatioPopover'
import { DurationPopover } from '../options/DurationPopover'
import { QualityPopover } from '../options/QualityPopover'
import { ResolutionPopover } from '../options/ResolutionPopover'

export const SETTINGS_CHIPS_CLASSES =
  'flex gap-2 [&:has(>button:nth-child(3))]:grid [&:has(>button:nth-child(3))]:grid-cols-2'

/**
 * Duration, aspect ratio, resolution and quality controls.
 */
export function SettingsRow() {
  return (
    <div data-settings-row className={cn('mt-2', SETTINGS_CHIPS_CLASSES)}>
      <DurationPopover />
      <AspectRatioPopover />
      <ResolutionPopover />
      <QualityPopover />
    </div>
  )
}
