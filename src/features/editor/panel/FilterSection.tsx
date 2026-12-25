'use client'

import { isNil } from 'lodash-es'

import { LOOK_IDS, LOOK_LABELS } from '@/core/editor/looks'
import type { EditorClip } from '@/core/editor/types'

import { editSelected } from '../editor-commands'
import { copyClipStyle, pasteClipStyle, useStyleClipboard } from '../style-commands'
import { PanelSection } from './PanelSection'
import { PictureTile } from './PictureTile'
import { SettingSlider } from './SettingSlider'
import { StyleActions } from './StyleActions'

interface FilterSectionProps {
  clip: EditorClip
  pictures: Record<string, string>
}

/** One click styles. Every tile shows the clip itself. */
export function FilterSection(props: FilterSectionProps) {
  const { clip, pictures } = props

  const canPaste = useStyleClipboard((state) => {
    return !isNil(state.style)
  })

  const handleCopy = () => {
    copyClipStyle(clip)
  }

  const actions = (
    <StyleActions style="style" canPaste={canPaste} onCopy={handleCopy} onPaste={pasteClipStyle} />
  )

  return (
    <PanelSection title="Filters" action={actions}>
      <div className="grid grid-cols-4 gap-1.5">
        {LOOK_IDS.map((look) => {
          const handleClick = () => {
            editSelected((current) => {
              return { ...current, look }
            })
          }

          return (
            <PictureTile
              key={look}
              label={LOOK_LABELS[look]}
              src={pictures[`look:${look}`]}
              isActive={clip.look === look}
              onClick={handleClick}
            />
          )
        })}
      </div>
      {clip.look !== 'none' && (
        <SettingSlider clip={clip} setting="lookAmount" label="Strength" resetTo={100} />
      )}
    </PanelSection>
  )
}
