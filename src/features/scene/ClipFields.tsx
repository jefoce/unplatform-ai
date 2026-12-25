'use client'

import {
  type ClipAspect,
  type ClipFormat,
  OUTPUT_TITLES,
  SCENE_OUTPUTS,
  type SceneMode,
  type SceneOutput,
} from '@/core/scene/clip'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { AspectPopover } from './AspectPopover'
import { LengthPopover } from './LengthPopover'
import { PanelSection } from './PanelSection'
import { setMode } from './scene-actions'
import { editScene, useSceneStore } from './scene-store'

const MODES: SegmentedOption<SceneMode>[] = [
  { value: 'clip', label: 'Animated clip' },
  { value: 'still', label: 'One shot' },
]

const OUTPUTS = SCENE_OUTPUTS.map((output) => {
  return { value: output, label: OUTPUT_TITLES[output] }
})

function handleOutput(output: SceneOutput): void {
  useSceneStore.setState({ output, view: 'shot' })
}

function changeFormat(change: Partial<ClipFormat>): void {
  editScene('format', (document) => {
    return { ...document, format: { ...document.format, ...change } }
  })
}

function handleAspect(aspect: ClipAspect): void {
  changeFormat({ aspect })
}

function handleSeconds(seconds: number): void {
  changeFormat({ seconds })
}

interface ClipFieldsProps {
  format: ClipFormat
}

/** Length, shape and look. Keys keep their share of the clip when the length changes. */
export function ClipFields(props: ClipFieldsProps) {
  const { format } = props

  const output = useSceneStore((state) => {
    return state.output
  })

  return (
    <PanelSection title="Result" layout="rows">
      <SegmentedControl
        label="Kind"
        size="sm"
        className="mb-2 w-full"
        options={MODES}
        value={format.mode}
        onChange={setMode}
      />
      <div className="flex items-center gap-2">
        {format.mode === 'clip' && (
          <LengthPopover seconds={format.seconds} onChange={handleSeconds} />
        )}
        <AspectPopover aspect={format.aspect} onChange={handleAspect} />
      </div>
      <SegmentedControl
        label="Output"
        size="sm"
        className="mt-2 w-full"
        options={OUTPUTS}
        value={output}
        onChange={handleOutput}
      />
    </PanelSection>
  )
}
