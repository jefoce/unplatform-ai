'use client'

import { isEqual } from 'lodash-es'

import { CLIP_FITS, type ClipFit, type EditorClip, FULL_BOX } from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import { Button } from '@/ui/Button'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { editSelected } from '../editor-commands'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'

interface LayoutSectionProps {
  clip: EditorClip
}

const FIT_OPTIONS: SegmentedOption<ClipFit>[] = [
  { value: 'fit', label: 'Fit' },
  { value: 'fill', label: 'Fill' },
]

function handleFit(value: string): void {
  if (isOneOf(CLIP_FITS, value)) {
    editSelected((clip) => {
      return { ...clip, fit: value }
    })
  }
}

function handleReset(): void {
  editSelected((clip) => {
    return { ...clip, box: FULL_BOX }
  })
}

/** How the picture fills its place. The place itself is set on the player. */
export function LayoutSection(props: LayoutSectionProps) {
  const { clip } = props
  const hasFit = clip.kind !== 'title'
  const isMoved = hasFit && !isEqual(clip.box, FULL_BOX)

  const reset = isMoved && (
    <Button size="sm" variant="ghost" className="-mr-3" onClick={handleReset}>
      Reset place
    </Button>
  )

  return (
    <PanelSection title="Picture" action={reset}>
      {hasFit && (
        <SegmentedControl options={FIT_OPTIONS} value={clip.fit} onChange={handleFit} size="sm" />
      )}
      <SettingSlider clip={clip} setting="opacity" resetTo={100} />
    </PanelSection>
  )
}
