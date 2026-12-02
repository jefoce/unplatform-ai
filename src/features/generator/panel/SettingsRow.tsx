'use client'

import { AspectRatioPopover } from '../options/AspectRatioPopover'
import { DurationPopover } from '../options/DurationPopover'
import { ResolutionPopover } from '../options/ResolutionPopover'

/** Duration, aspect ratio and resolution controls. */
export function SettingsRow() {
  return (
    <div data-settings-row className="mt-2 flex flex-wrap justify-end gap-2">
      <DurationPopover />
      <AspectRatioPopover />
      <ResolutionPopover />
    </div>
  )
}
