'use client'

import { isEmpty, isNil } from 'lodash-es'

import { cueText, editCue } from '@/core/editor/title-cues'
import { WORD_STYLES, type WordStyle } from '@/core/editor/title-schema'
import type { EditorClip } from '@/core/editor/types'

import { changeTitle, editTitle } from '../title/title-commands'
import { CaptionRow } from './CaptionRow'
import { ChoiceRow } from './ChoiceRow'
import { ColorRow } from './ColorRow'
import { PanelSection } from './PanelSection'

const WORD_LABELS = {
  none: 'Same as the rest',
  color: 'Color',
  plate: 'Colored box',
  pop: 'Pop',
  reveal: 'Appears when said',
} satisfies Record<WordStyle, string>

function handleWordStyle(wordStyle: WordStyle): void {
  editTitle((title) => {
    return { ...title, wordStyle }
  })
}

function handleWordColor(wordColor: string): void {
  changeTitle((title) => {
    return { ...title, wordColor }
  })
}

function handleCue(index: number, text: string): void {
  editTitle((title) => {
    return editCue(title, { index, text })
  })
}

interface CaptionSectionProps {
  clip: EditorClip
}

/** Spoken word style and the text of every caption. */
export function CaptionSection(props: CaptionSectionProps) {
  const { clip } = props
  const { title } = clip

  if (isNil(title) || isEmpty(title.cues)) {
    return null
  }

  const hasColor = title.wordStyle !== 'none' && title.wordStyle !== 'reveal'

  return (
    <PanelSection title="Captions">
      <ChoiceRow
        label="Spoken word"
        options={WORD_STYLES}
        labels={WORD_LABELS}
        value={title.wordStyle}
        onChange={handleWordStyle}
      />
      {hasColor && (
        <ColorRow label="Word color" value={title.wordColor} onChange={handleWordColor} />
      )}
      <div data-caption-list className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {title.cues.map((cue, index) => {
          return (
            <CaptionRow
              // New text from an undo starts the row again.
              key={`${cue.frame}:${cueText(cue)}`}
              clip={clip}
              cue={cue}
              index={index}
              onChange={handleCue}
            />
          )
        })}
      </div>
    </PanelSection>
  )
}
