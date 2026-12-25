'use client'

import { isNil } from 'lodash-es'

import { LOOK_IDS, LOOK_LABELS } from '@/core/editor/looks'

import { editSelected } from '../editor-commands'
import { useSelectedClip } from '../editor-store'
import { AdjustSection } from './AdjustSection'
import { EffectSection } from './EffectSection'
import { PanelHint } from './PanelHint'
import { PanelSection } from './PanelSection'
import { PictureTile } from './PictureTile'
import { PointsBar } from './PointsBar'
import { SettingSlider } from './SettingSlider'
import { ShareButton } from './ShareButton'
import { TitleEffects } from './TitleEffects'
import { useEffectPictures } from './use-effect-pictures'

/** Looks, effects and color sliders. Every tile shows the clip itself. */
export function EffectsPanel() {
  const clip = useSelectedClip()
  const pictures = useEffectPictures(clip)

  if (clip?.kind === 'title') {
    return <TitleEffects clip={clip} />
  }

  if (isNil(clip) || clip.kind === 'audio') {
    return <PanelHint text="Select a video, an image or a title to style it" />
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <PointsBar clip={clip} />
      <PanelSection title="Look" action={<ShareButton style="style" />}>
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
      <EffectSection clip={clip} pictures={pictures} />
      <AdjustSection clip={clip} />
    </div>
  )
}
