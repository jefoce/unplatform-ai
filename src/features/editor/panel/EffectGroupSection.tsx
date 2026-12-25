'use client'

import { isNil } from 'lodash-es'

import type { ClipTitle } from '@/core/editor/title-schema'
import type { EditorClip } from '@/core/editor/types'

import { changeTitle } from '../title/title-commands'
import { ColorRow } from './ColorRow'
import { PanelSection } from './PanelSection'
import { SettingSlider } from './SettingSlider'
import type { EffectGroup } from './title-effect-groups'

interface EffectGroupSectionProps {
  clip: EditorClip
  title: ClipTitle
  group: EffectGroup
}

/** One effect: its sliders with points, and its color. */
export function EffectGroupSection(props: EffectGroupSectionProps) {
  const { clip, title, group } = props
  const { color } = group

  const handleColor = (value: string) => {
    changeTitle((current) => {
      if (isNil(color)) {
        return current
      }

      return { ...current, [color]: value }
    })
  }

  return (
    <PanelSection title={group.title}>
      {group.sliders.map(({ setting, label, resetTo, range }) => {
        return (
          <SettingSlider
            key={setting}
            clip={clip}
            setting={setting}
            label={label}
            resetTo={resetTo}
            {...range}
          />
        )
      })}
      {!isNil(color) && (
        <ColorRow label={`${group.title} color`} value={title[color]} onChange={handleColor} />
      )}
    </PanelSection>
  )
}
