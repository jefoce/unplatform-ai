'use client'

import { EFFECT_IDS, EFFECT_LABELS, type EffectId } from '@/core/editor/effects'
import { dropDeadLines } from '@/core/editor/setting-points'
import type { EditorClip } from '@/core/editor/types'

import { editSelected } from '../editor-commands'
import { PanelSection } from './PanelSection'
import { PictureTile } from './PictureTile'
import { SettingSlider } from './SettingSlider'

interface EffectSectionProps {
  clip: EditorClip
  pictures: Record<string, string>
}

const START_AMOUNT = 50

function toggleEffect(clip: EditorClip, id: EffectId): EditorClip {
  const rest = clip.effects.filter((effect) => {
    return effect.id !== id
  })

  if (rest.length < clip.effects.length) {
    return dropDeadLines({ ...clip, effects: rest })
  }

  return { ...clip, effects: [...clip.effects, { id, amount: START_AMOUNT }] }
}

/** Effect tiles, and one strength slider for each effect in use. */
export function EffectSection(props: EffectSectionProps) {
  const { clip, pictures } = props

  return (
    <PanelSection title="Effects">
      <div className="grid grid-cols-5 gap-1.5">
        {EFFECT_IDS.map((id) => {
          const isActive = clip.effects.some((effect) => {
            return effect.id === id
          })

          const handleClick = () => {
            editSelected((current) => {
              return toggleEffect(current, id)
            })
          }

          return (
            <PictureTile
              key={id}
              label={EFFECT_LABELS[id]}
              src={pictures[`effect:${id}`]}
              isActive={isActive}
              onClick={handleClick}
            />
          )
        })}
      </div>
      {clip.effects.map(({ id }) => {
        // Mirror is on or off.
        if (id === 'mirror') {
          return null
        }

        return (
          <div key={id} className="ui-enter">
            <SettingSlider clip={clip} setting={`effect:${id}`} resetTo={START_AMOUNT} />
          </div>
        )
      })}
    </PanelSection>
  )
}
