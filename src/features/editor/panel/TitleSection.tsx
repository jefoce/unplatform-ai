'use client'

import { isEmpty, isNil } from 'lodash-es'
import type { ChangeEvent } from 'react'

import { NEW_TITLE, TITLE_FONTS, type TitleFont } from '@/core/editor/title-schema'
import type { EditorClip } from '@/core/editor/types'

import { useEditorStore } from '../editor-store'
import { changeTitle, editTitle } from '../title/title-commands'
import { FONT_LABELS } from '../title/title-font'
import { ChoiceRow } from './ChoiceRow'
import { percent } from './format-value'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'
import { TitleButtons } from './TitleButtons'
import { TitleColors } from './TitleColors'
import { ValueSlider } from './ValueSlider'

interface TitleSectionProps {
  clip: EditorClip
}

function handleText(event: ChangeEvent<HTMLTextAreaElement>): void {
  const text = event.target.value

  changeTitle((title) => {
    return { ...title, text }
  })
}

function handleFont(font: TitleFont): void {
  editTitle((title) => {
    return { ...title, font }
  })
}

function handleLeading(leading: number): void {
  changeTitle((title) => {
    return { ...title, leading }
  })
}

/** Words and letters of a title. The size is the frame on the stage. */
export function TitleSection(props: TitleSectionProps) {
  const { clip } = props
  const { title } = clip

  const commit = useEditorStore((state) => {
    return state.commit
  })

  if (isNil(title)) {
    return null
  }

  return (
    <PanelSection title="Text">
      {isEmpty(title.cues) && (
        <textarea
          aria-label="Title text"
          rows={2}
          maxLength={300}
          value={title.text}
          onChange={handleText}
          onBlur={commit}
          className="w-full resize-none rounded-control glass-control px-3 py-2 text-sm text-fg outline-none"
        />
      )}
      <ChoiceRow
        label="Font"
        options={TITLE_FONTS}
        labels={FONT_LABELS}
        value={title.font}
        onChange={handleFont}
      />
      <TitleButtons title={title} />
      <TitleColors title={title} />
      <SettingSlider
        clip={clip}
        setting="title:spacing"
        label="Letters"
        min={-10}
        max={100}
        resetTo={0}
      />
      <ValueSlider
        label="Lines"
        value={title.leading}
        min={80}
        max={200}
        resetTo={NEW_TITLE.leading}
        format={percent}
        onChange={handleLeading}
      />
    </PanelSection>
  )
}
