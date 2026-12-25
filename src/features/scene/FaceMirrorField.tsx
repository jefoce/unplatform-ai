'use client'

import { DEFAULT_SOFTNESS } from '@/core/scene/skin-physics'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { changeSoftness } from './face-actions'
import { PanelSection } from './PanelSection'
import { PanelSlider } from './PanelSlider'
import { type FaceDots, useSceneStore } from './scene-store'
import { ToggleRow } from './ToggleRow'

const DOTS: SegmentedOption<FaceDots>[] = [
  { value: 'muscles', label: 'Move muscles' },
  { value: 'skin', label: 'Pull skin' },
]

function handleMirror(isFaceMirrored: boolean): void {
  useSceneStore.setState({ isFaceMirrored })
}

function handleDots(faceDots: FaceDots): void {
  useSceneStore.setState({ faceDots })
}

interface FaceMirrorFieldProps {
  softness: number | undefined
}

/** Belongs to the dots on the face in the picture. */
export function FaceMirrorField(props: FaceMirrorFieldProps) {
  const { softness = DEFAULT_SOFTNESS } = props
  const percent = Math.round(softness * 100)

  const isMirrored = useSceneStore((state) => {
    return state.isFaceMirrored
  })

  const dots = useSceneStore((state) => {
    return state.faceDots
  })

  return (
    <PanelSection title="Drag the dots on the face" layout="rows">
      <SegmentedControl
        label="Dots"
        size="sm"
        className="mb-2 w-full"
        options={DOTS}
        value={dots}
        onChange={handleDots}
      />
      <ToggleRow label="Move both sides" isOn={isMirrored} onChange={handleMirror} />
      <PanelSlider
        label="Loose skin"
        min={0}
        max={100}
        value={percent}
        text={`${String(percent)}%`}
        onChange={changeSoftness}
      />
    </PanelSection>
  )
}
