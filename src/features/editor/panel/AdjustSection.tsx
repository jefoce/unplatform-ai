'use client'

import type { SettingId } from '@/core/editor/setting-ids'
import { hasLine } from '@/core/editor/setting-points'
import { type EditorClip, NO_ADJUST } from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import { Button } from '@/ui/Button'

import { editSelected } from '../editor-commands'
import { signed } from './format-value'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'

interface AdjustSectionProps {
  clip: EditorClip
}

const SLIDERS = [
  'brightness',
  'contrast',
  'saturation',
  'warmth',
] as const satisfies readonly SettingId[]

function handleReset(): void {
  editSelected((clip) => {
    const lines = clip.lines.filter((line) => {
      return !isOneOf(SLIDERS, line.setting)
    })

    return { ...clip, adjust: NO_ADJUST, lines }
  })
}

/** Color sliders that can change over time with points. They work on top of the grade. */
export function AdjustSection(props: AdjustSectionProps) {
  const { clip } = props

  const isChanged = SLIDERS.some((setting) => {
    return clip.adjust[setting] !== 0 || hasLine(clip, setting)
  })

  const reset = isChanged && (
    <Button size="sm" variant="ghost" className="-mr-3" onClick={handleReset}>
      Reset
    </Button>
  )

  return (
    <PanelSection title="Over time" action={reset}>
      {SLIDERS.map((setting) => {
        return (
          <SettingSlider
            key={setting}
            clip={clip}
            setting={setting}
            min={-100}
            max={100}
            resetTo={0}
            format={signed}
          />
        )
      })}
    </PanelSection>
  )
}
