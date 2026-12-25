'use client'

import { LOOK_IDS, LOOK_LABELS } from '@/core/editor/looks'
import type { EditorClip } from '@/core/editor/types'

import { editSelected } from '../editor-commands'
import { PanelSection } from './PanelSection'
import { PictureTile } from './PictureTile'
import { SettingSlider } from './SettingSlider'
import { ShareButton } from './ShareButton'

interface FilterSectionProps {
  clip: EditorClip
  pictures: Record<string, string>
}

/** One click styles. Every tile shows the clip itself. */
export function FilterSection(props: FilterSectionProps) {
  const { clip, pictures } = props

  return (
    <PanelSection title="Filters" action={<ShareButton style="style" />}>
      <div className="grid grid-cols-5 gap-1.5">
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
