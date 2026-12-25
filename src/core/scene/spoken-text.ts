import type { VoiceLanguage } from './voice-line'

/** Signs the model reads wrong or not at all, and what stands for them. */
const SIGNS: readonly [RegExp, string][] = [
  [/[–‑—]/gu, '-'],
  [/[“”«»„]/gu, '"'],
  [/[‘’´`]/gu, "'"],
  [/[_[\]|/#\\→←<>{}*~^=]/gu, ' '],
  [/@/gu, ' at '],
  [/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}]/gu, ' '],
  [/\s+(?=[,.!?;:])/gu, ''],
  [/\s+/gu, ' '],
]

/** Without an end the voice stops in the middle of a breath. */
const ENDS = /[.!?;:,'")…。」』】]$/u

/** The text as the model reads it: plain signs, one line, a clear end and its language. */
export function spokenText(text: string, language: VoiceLanguage): string {
  let plain = text.normalize('NFKD')

  for (const [sign, replacement] of SIGNS) {
    plain = plain.replace(sign, replacement)
  }

  plain = plain.trim()

  if (!ENDS.test(plain)) {
    plain += '.'
  }

  return `<${language}>${plain}</${language}>`
}

const QUIET = 0.01

interface QuietEndsParams {
  samples: Float32Array
  sampleRate: number

  /** Seconds of silence that stay on both ends. */
  keep: number
}

/** Cuts the silence around a voice, so the words start right where the user puts them. */
export function withoutQuietEnds(params: QuietEndsParams): Float32Array {
  const { samples, sampleRate, keep } = params
  const margin = Math.round(keep * sampleRate)

  const isLoud = (sample: number): boolean => {
    return Math.abs(sample) > QUIET
  }

  const first = samples.findIndex(isLoud)

  if (first === -1) {
    return samples
  }

  return samples.slice(Math.max(0, first - margin), samples.findLastIndex(isLoud) + margin)
}

/** True when there is something to say, not only signs. */
export function hasWords(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

/** Numbers of the letters for the model. Letters it does not know are left out. */
export function letterNumbers(text: string, letters: readonly number[]): number[] {
  return Array.from({ length: text.length }, (_, index) => {
    return letters[text.charCodeAt(index)] ?? -1
  }).filter((number) => {
    return number >= 0
  })
}
