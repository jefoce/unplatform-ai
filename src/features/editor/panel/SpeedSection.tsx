'use client'

import { setClipSpeed } from '@/core/editor/clip-edits'
import type { EditorClip } from '@/core/editor/types'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { useEditorStore } from '../editor-store'
import { speedText } from './format-value'
import { PanelSection } from './PanelSection'
import { ValueSlider } from './ValueSlider'

interface SpeedSectionProps {
  clip: EditorClip
}

const SPEEDS = ['0.5', '1', '1.5', '2', '4']

const OPTIONS = SPEEDS.map((speed) => {
  return { value: speed, label: `${speed}x` }
})

/** Faster or slower with the pitch kept. Later clips on the track move along. */
export function SpeedSection(props: SpeedSectionProps) {
  const { clip } = props
  const { drag, commit } = useEditorStore.getState()

  const handleSpeed = (speed: number) => {
    drag((project) => {
      return setClipSpeed(project, { clipId: clip.id, speed })
    })
  }

  const handlePreset = (value: string) => {
    handleSpeed(Number(value))
    commit()
  }

  return (
    <PanelSection title="Speed">
      <SegmentedControl
        options={OPTIONS}
        value={String(clip.speed)}
        onChange={handlePreset}
        size="sm"
      />
      <ValueSlider
        label="Speed"
        value={clip.speed}
        min={0.25}
        max={4}
        step={0.05}
        resetTo={1}
        format={speedText}
        onChange={handleSpeed}
      />
    </PanelSection>
  )
}
