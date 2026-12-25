import { EFFECT_IDS, EFFECT_LABELS, type EffectId } from './effects'
import { TITLE_NUMBERS, type TitleNumber } from './title-schema'

const PICTURE_SETTINGS = ['opacity', 'lookAmount'] as const

type PictureSetting = (typeof PICTURE_SETTINGS)[number]

const ADJUST_SETTINGS = ['brightness', 'contrast', 'saturation', 'warmth'] as const

type AdjustSetting = (typeof ADJUST_SETTINGS)[number]

/** Mirror is on or off, so there is nothing to move. */
const MOVING_EFFECTS = EFFECT_IDS.filter((id) => {
  return id !== 'mirror'
})

export type SettingId =
  PictureSetting | AdjustSetting | `effect:${EffectId}` | `title:${TitleNumber}`

/** Every setting of a clip that can change over time, apart from its place and its volume. */
export const SETTING_IDS: readonly SettingId[] = [
  ...PICTURE_SETTINGS,
  ...ADJUST_SETTINGS,
  ...MOVING_EFFECTS.map((id) => {
    return `effect:${id}` as const
  }),
  ...TITLE_NUMBERS.map((key) => {
    return `title:${key}` as const
  }),
]

const KNOWN_SETTINGS = new Set<string>(SETTING_IDS)

export function isSettingId(value: string): value is SettingId {
  return KNOWN_SETTINGS.has(value)
}

/** Settings of the filter, the colors and the effects of a picture. */
export function isStyleSetting(id: SettingId): boolean {
  return id !== 'opacity' && !id.startsWith('title:')
}

const PLAIN_LABELS: Record<PictureSetting | AdjustSetting, string> = {
  opacity: 'Opacity',
  lookAmount: 'Filter strength',
  brightness: 'Brightness',
  contrast: 'Contrast',
  saturation: 'Saturation',
  warmth: 'Warmth',
}

const TITLE_LABELS: Record<TitleNumber, string> = {
  spacing: 'Letter spacing',
  outline: 'Outline',
  shadow: 'Shadow',
  shadowBlur: 'Shadow softness',
  shadowDistance: 'Shadow distance',
  shadowAngle: 'Shadow angle',
  glow: 'Glow',
  plate: 'Background',
  plateRound: 'Background corners',
  blur: 'Text blur',
  split: 'Color split',
}

interface PicturePlace {
  part: 'picture'
  key: PictureSetting
}

interface AdjustPlace {
  part: 'adjust'
  key: AdjustSetting
}

interface EffectPlace {
  part: 'effect'
  key: EffectId
}

interface TitlePlace {
  part: 'title'
  key: TitleNumber
}

/** Which part of a clip a setting belongs to. */
type SettingPlace = PicturePlace | AdjustPlace | EffectPlace | TitlePlace

function has<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value)
}

export function settingPlace(id: SettingId): SettingPlace {
  if (has(PICTURE_SETTINGS, id)) {
    return { part: 'picture', key: id }
  }

  if (has(ADJUST_SETTINGS, id)) {
    return { part: 'adjust', key: id }
  }

  const key = id.slice(id.indexOf(':') + 1)

  if (has(EFFECT_IDS, key) && id.startsWith('effect:')) {
    return { part: 'effect', key }
  }

  if (has(TITLE_NUMBERS, key)) {
    return { part: 'title', key }
  }

  throw new Error(`Unknown setting ${id}`)
}

export function settingLabel(id: SettingId): string {
  const { part, key } = settingPlace(id)

  if (part === 'effect') {
    return EFFECT_LABELS[key]
  }

  if (part === 'title') {
    return TITLE_LABELS[key]
  }

  return PLAIN_LABELS[key]
}
