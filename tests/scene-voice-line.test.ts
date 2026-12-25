import { describe, expect, it } from 'vitest'

import {
  hasWords,
  letterNumbers,
  spokenText,
  withoutQuietEnds,
} from '../src/core/scene/spoken-text'
import { languageOf, maxLineOf, VoiceLineSchema } from '../src/core/scene/voice-line'

describe('a typed line', () => {
  it('follows the letters while someone types', () => {
    expect(languageOf('Привіт, як справи?', 'en')).toBe('uk')
    expect(languageOf('Как дела?', 'en')).toBe('ru')
    expect(languageOf('こんにちは', 'en')).toBe('ja')
    expect(languageOf('안녕하세요', 'en')).toBe('ko')
    expect(languageOf('Hello', 'uk')).toBe('en')
  })

  it('keeps the chosen language when the letters allow it', () => {
    expect(languageOf('Hola, amigo', 'es')).toBe('es')
    expect(languageOf('Добро утро', 'bg')).toBe('bg')
    expect(languageOf('Добре', 'uk')).toBe('uk')
    expect(languageOf('', 'de')).toBe('de')
  })

  it('turns signs the model cannot read into ones it can', () => {
    expect(spokenText('  “Hi” — it’s me 🙂 , ok ?  ', 'en')).toBe('<en>"Hi" - it\'s me, ok?</en>')
    expect(spokenText('me@home\nnow', 'en')).toBe('<en>me at home now.</en>')
  })

  it('leaves out letters the model does not know', () => {
    const letters: number[] = []

    letters[97] = 5
    letters[98] = -1

    expect(letterNumbers('abca', letters)).toEqual([5, 5])
  })

  it('cuts the silence around the words', () => {
    const samples = new Float32Array(100)

    samples.fill(0.5, 40, 60)

    expect(withoutQuietEnds({ samples, sampleRate: 100, keep: 0.05 })).toHaveLength(29)

    expect(
      withoutQuietEnds({ samples: new Float32Array(9), sampleRate: 100, keep: 0 }),
    ).toHaveLength(9)
  })

  it('needs words, and has a limit', () => {
    const line = { voice: 'F1', language: 'en' }

    expect(hasWords('...!')).toBe(false)
    expect(hasWords('42')).toBe(true)
    expect(maxLineOf('ja')).toBeLessThan(maxLineOf('en'))
    expect(VoiceLineSchema.safeParse({ ...line, text: ' ' }).success).toBe(false)
    expect(VoiceLineSchema.safeParse({ ...line, text: 'a'.repeat(301) }).success).toBe(false)
  })
})
