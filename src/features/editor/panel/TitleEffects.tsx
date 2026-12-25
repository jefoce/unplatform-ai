'use client'

import { isNil } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'

import { styleTitle } from '../title/title-commands'
import { EffectGroupSection } from './EffectGroupSection'
import { PanelSection } from './PanelSection'
import { PointsBar } from './PointsBar'
import { TITLE_EFFECT_GROUPS } from './title-effect-groups'
import { TitleMoves } from './TitleMoves'
import { TitleStyles } from './TitleStyles'

interface TitleEffectsProps {
  clip: EditorClip
}

/** Styles, movement and every effect of the letters. */
export function TitleEffects(props: TitleEffectsProps) {
  const { clip } = props
  const { title } = clip

  if (isNil(title)) {
    return null
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <PointsBar clip={clip} />
      <PanelSection title="Style">
        <TitleStyles onPick={styleTitle} />
      </PanelSection>
      <TitleMoves title={title} />
      {TITLE_EFFECT_GROUPS.map((group) => {
        return <EffectGroupSection key={group.title} clip={clip} title={title} group={group} />
      })}
    </div>
  )
}
