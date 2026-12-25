import { isNil } from 'lodash-es'
import { z } from 'zod'

export const VOICE_MODEL_ID = 'supertonic-3'

/** The voices of the model. It cannot learn other ones. */
export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'] as const

export type VoiceId = (typeof VOICES)[number]

export const VOICE_LABELS: Record<VoiceId, string> = {
  F1: 'Woman 1',
  F2: 'Woman 2',
  F3: 'Woman 3',
  F4: 'Woman 4',
  F5: 'Woman 5',
  M1: 'Man 1',
  M2: 'Man 2',
  M3: 'Man 3',
  M4: 'Man 4',
  M5: 'Man 5',
}

/** English first, then by name. */
export const VOICE_LANGUAGES = [
  'en',
  'ar',
  'bg',
  'hr',
  'cs',
  'da',
  'nl',
  'et',
  'fi',
  'fr',
  'de',
  'el',
  'hi',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lv',
  'lt',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sl',
  'es',
  'sv',
  'tr',
  'uk',
  'vi',
] as const

export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]

export const LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  en: 'English',
  ar: 'Arabic',
  bg: 'Bulgarian',
  hr: 'Croatian',
  cs: 'Czech',
  da: 'Danish',
  nl: 'Dutch',
  et: 'Estonian',
  fi: 'Finnish',
  fr: 'French',
  de: 'German',
  el: 'Greek',
  hi: 'Hindi',
  hu: 'Hungarian',
  id: 'Indonesian',
  it: 'Italian',
  ja: 'Japanese',
  ko: 'Korean',
  lv: 'Latvian',
  lt: 'Lithuanian',
  pl: 'Polish',
  pt: 'Portuguese',
  ro: 'Romanian',
  ru: 'Russian',
  sk: 'Slovak',
  sl: 'Slovenian',
  es: 'Spanish',
  sv: 'Swedish',
  tr: 'Turkish',
  uk: 'Ukrainian',
  vi: 'Vietnamese',
}

/** The model gets worse with longer texts. About 20 seconds of speech. */
const MAX_LINE = 300

/** One sign of these languages takes as long as several letters. */
const MAX_SHORT_LINE = 120

export function maxLineOf(language: VoiceLanguage): number {
  if (language === 'ja' || language === 'ko') {
    return MAX_SHORT_LINE
  }

  return MAX_LINE
}

/** What a person says, and who says it. */
export const VoiceLineSchema = z.object({
  text: z.string().trim().min(1).max(MAX_LINE),
  voice: z.enum(VOICES),
  language: z.enum(VOICE_LANGUAGES),
})

export type VoiceLine = z.infer<typeof VoiceLineSchema>

/** Languages with their own letters. Ukrainian comes first, its letters are not in Russian. */
const LETTERS: readonly [RegExp, VoiceLanguage][] = [
  [/[іїєґ]/iu, 'uk'],
  [/\p{Script=Cyrillic}/u, 'ru'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  [/\p{Script=Hangul}/u, 'ko'],
  [/\p{Script=Arabic}/u, 'ar'],
  [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Greek}/u, 'el'],
]

const CYRILLIC: readonly VoiceLanguage[] = ['uk', 'ru', 'bg']
const OWN_LETTERS: readonly VoiceLanguage[] = ['bg', 'uk', 'ru', 'ja', 'ko', 'ar', 'hi', 'el']

/** Follows the letters while someone types. The chosen language stays when it can be right. */
export function languageOf(text: string, chosen: VoiceLanguage): VoiceLanguage {
  const found = LETTERS.find(([letters]) => {
    return letters.test(text)
  })?.[1]

  if (!isNil(found)) {
    const isPlainCyrillic = found === 'ru' && CYRILLIC.includes(chosen)
    const kept = isPlainCyrillic ? chosen : found

    return kept
  }

  if (/\p{Script=Latin}/u.test(text) && OWN_LETTERS.includes(chosen)) {
    return 'en'
  }

  return chosen
}
