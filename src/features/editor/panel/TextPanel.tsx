'use client'

import type { TitleStyle } from '@/core/editor/title-styles'

import { CaptionMaker } from '../captions/CaptionMaker'
import { addTitle } from '../new-items'
import { showTitle } from '../title/title-commands'
import { PanelSection } from './PanelSection'
import { TitleStyles } from './TitleStyles'

function handleAdd(style: TitleStyle): void {
  addTitle(style)
  showTitle()
}

/** Everything that adds text: ready titles, and captions made from speech. */
export function TextPanel() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <PanelSection title="Add a title">
        <TitleStyles onPick={handleAdd} />
      </PanelSection>
      <CaptionMaker />
    </div>
  )
}
