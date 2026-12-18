'use client'

import { AspectRatioPopover } from '../options/AspectRatioPopover'
import { DurationPopover } from '../options/DurationPopover'
import { QualityPopover } from '../options/QualityPopover'
import { ResolutionPopover } from '../options/ResolutionPopover'

/**
 * Duration, aspect ratio, resolution and quality controls.
 */
export function SettingsRow() {
  return (
    <div
      data-settings-row
      className="mt-2 flex gap-2 [&:has(>button:nth-child(4))]:grid [&:has(>button:nth-child(4))]:grid-cols-2"
    >
      <DurationPopover />
      <AspectRatioPopover />
      <ResolutionPopover />
      <QualityPopover />
    </div>
  )
}
