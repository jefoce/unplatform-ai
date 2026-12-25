'use client'

import {
  BACKGROUND_KINDS,
  type BackgroundKind,
  type EditorProject,
  NEW_BACKGROUND,
} from '@/core/editor/types'
import { isOneOf } from '@/core/guards'
import type { SegmentedOption } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { changeBackground } from './canvas-commands'
import { SECTION_TITLE_CLASSES } from './editor-classes'
import { useEditorStore } from './editor-store'
import { ColorField } from './panel/ColorField'
import { percent } from './panel/format-value'
import { ValueSlider } from './panel/ValueSlider'

interface BackgroundFormProps {
  project: EditorProject
}

const OPTIONS: SegmentedOption<BackgroundKind>[] = [
  { value: 'color', label: 'Color' },
  { value: 'blur', label: 'Blurred content' },
]

function handleKind(backgroundKind: string): void {
  if (isOneOf(BACKGROUND_KINDS, backgroundKind)) {
    changeBackground({ backgroundKind })
    useEditorStore.getState().commit()
  }
}

function handleColor(background: string): void {
  changeBackground({ background })
}

function handleBlur(backgroundBlur: number): void {
  changeBackground({ backgroundBlur })
}

function handleLight(backgroundLight: number): void {
  changeBackground({ backgroundLight })
}

/** What shows behind the clips: a color, or what is playing, blurred over the whole canvas. */
export function BackgroundForm(props: BackgroundFormProps) {
  const { project } = props
  const isBlur = project.backgroundKind === 'blur'

  return (
    <div data-background-form className="flex flex-col gap-1.5">
      <h3 className={SECTION_TITLE_CLASSES}>Background</h3>
      <SegmentedControl
        options={OPTIONS}
        value={project.backgroundKind}
        onChange={handleKind}
        size="sm"
      />
      {!isBlur && (
        <ColorField label="Background" value={project.background} onChange={handleColor} />
      )}
      {isBlur && (
        <>
          <ValueSlider
            label="Blur"
            value={project.backgroundBlur}
            min={0}
            max={100}
            resetTo={NEW_BACKGROUND.blur}
            format={percent}
            onChange={handleBlur}
          />
          <ValueSlider
            label="Brightness"
            value={project.backgroundLight}
            min={0}
            max={100}
            resetTo={NEW_BACKGROUND.light}
            format={percent}
            onChange={handleLight}
          />
        </>
      )}
    </div>
  )
}
