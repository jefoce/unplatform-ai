'use client'

import { type ClipFit, type EditorClip, NEW_BARS } from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { changeSelected, editSelected } from '../editor-commands'
import { ColorField } from './ColorField'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'
import { ShareButton } from './ShareButton'

interface BarsSectionProps {
  clip: EditorClip
}

const BAR_FITS = ['fit', 'blur', 'color'] as const satisfies readonly ClipFit[]

const OPTIONS: SegmentedOption<ClipFit>[] = [
  { value: 'fit', label: 'None' },
  { value: 'blur', label: 'Blur' },
  { value: 'color', label: 'Color' },
]

function handleKind(value: string): void {
  if (isOneOf(BAR_FITS, value)) {
    editSelected((clip) => {
      return { ...clip, fit: value }
    })
  }
}

function handleColor(barColor: string): void {
  changeSelected((clip) => {
    return { ...clip, barColor }
  })
}

/** What fills the space around a picture that does not cover its frame. */
export function BarsSection(props: BarsSectionProps) {
  const { clip } = props

  return (
    <PanelSection title="Bars" action={<ShareButton style="bars" />}>
      <SegmentedControl options={OPTIONS} value={clip.fit} onChange={handleKind} size="sm" />
      {clip.fit === 'fit' && (
        <p className="text-xs text-fg-3">The canvas background or the track below shows</p>
      )}
      {clip.fit === 'blur' && (
        <>
          <SettingSlider clip={clip} setting="barBlur" label="Blur" resetTo={NEW_BARS.barBlur} />
          <SettingSlider
            clip={clip}
            setting="barLight"
            label="Brightness"
            resetTo={NEW_BARS.barLight}
          />
        </>
      )}
      {clip.fit === 'color' && (
        <ColorField label="Bar color" value={clip.barColor} onChange={handleColor} />
      )}
    </PanelSection>
  )
}
