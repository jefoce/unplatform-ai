import type { SettingId } from '@/core/editor/setting-ids'
import { NEW_TITLE } from '@/core/editor/title-schema'

import { degrees } from './format-value'

type TitleColor = 'outlineColor' | 'shadowColor' | 'glowColor' | 'plateColor'

interface SliderRange {
  min: number
  max: number
  format: (value: number) => string
}

interface EffectSlider {
  setting: SettingId & `title:${string}`
  label: string
  resetTo: number

  /** Limits other than 0 to 100 percent. */
  range?: SliderRange
}

export interface EffectGroup {
  title: string
  color: TitleColor | null
  sliders: EffectSlider[]
}

/** Effects of the letters, in the order of the panel. */
export const TITLE_EFFECT_GROUPS: EffectGroup[] = [
  {
    title: 'Shadow',
    color: 'shadowColor',
    sliders: [
      { setting: 'title:shadow', label: 'Strength', resetTo: NEW_TITLE.shadow },
      { setting: 'title:shadowBlur', label: 'Softness', resetTo: NEW_TITLE.shadowBlur },
      { setting: 'title:shadowDistance', label: 'Distance', resetTo: NEW_TITLE.shadowDistance },
      {
        setting: 'title:shadowAngle',
        label: 'Angle',
        resetTo: NEW_TITLE.shadowAngle,
        range: { min: -180, max: 180, format: degrees },
      },
    ],
  },
  {
    title: 'Outline',
    color: 'outlineColor',
    sliders: [{ setting: 'title:outline', label: 'Width', resetTo: 0 }],
  },
  {
    title: 'Glow',
    color: 'glowColor',
    sliders: [{ setting: 'title:glow', label: 'Strength', resetTo: 0 }],
  },
  {
    title: 'Background',
    color: 'plateColor',
    sliders: [
      { setting: 'title:plate', label: 'Opacity', resetTo: 0 },
      { setting: 'title:plateRound', label: 'Corners', resetTo: NEW_TITLE.plateRound },
    ],
  },
  {
    title: 'Blur and split',
    color: null,
    sliders: [
      { setting: 'title:blur', label: 'Blur', resetTo: 0 },
      { setting: 'title:split', label: 'Color split', resetTo: 0 },
    ],
  },
]
