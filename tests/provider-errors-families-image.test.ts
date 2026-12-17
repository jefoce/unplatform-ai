import { describe, expect, it } from 'vitest'

import { findImagePreset } from '../src/core/presets/image'
import { friendlyError } from '../src/core/provider-errors'
import { OPENROUTER_DESCRIPTOR } from '../src/core/providers/openrouter'

const HTTP_RULES = OPENROUTER_DESCRIPTOR.httpRules

const REF = 'The request has too many or too large reference images.'
const UNSUPPORTED = 'This model cannot read one of the input files.'
const COPYRIGHT = 'The request uses material the provider blocks.'
const CREDITS = 'Not enough OpenRouter credits.'
const BUSY = 'Too many requests to OpenRouter.'
const TIMEOUT = 'The model took too long to respond.'
const DOWN = 'The model is down right now.'

type CaseRow = readonly [raw: string, title: string, kind: string]

interface Family {
  presetId: string
  rows: readonly CaseRow[]
}

const FAMILIES: readonly Family[] = [
  {
    presetId: 'flux-3-1-image',
    rows: [
      ['safety_tolerance', 'FLUX moderation blocked this request.', 'content'],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      ['invalid size', 'FLUX does not accept this image size.', 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'gemini-nano-banana-3',
    rows: [
      [
        'The prompt was blocked because of safety',
        'Gemini blocked the prompt for safety.',
        'content',
      ],
      [
        'Candidate blocked for RECITATION',
        'Gemini blocked the result as copied material.',
        'copyright',
      ],
      ['invalid resolution', 'Gemini does not accept this image size or ratio.', 'input'],
      ['Request payload size exceeds the limit.', 'The reference images are too large.', 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'minimax-h3-image',
    rows: [
      ['sensitive content flagged', "MiniMax's content check flagged this request.", 'content'],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      ['invalid image size', 'MiniMax does not accept this image size.', 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'gpt-image-2',
    rows: [
      ['moderation_blocked', 'OpenAI moderation blocked this request.', 'content'],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      [
        'Invalid value for quality with size.',
        'This quality and size combination is not supported.',
        'input',
      ],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'seedream-5-5',
    rows: [
      [
        'InputImageSensitiveContentDetected',
        "Seedream's content check flagged this request.",
        'content',
      ],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      ['invalid image size', 'Seedream does not accept this image size.', 'input'],
      ['input detection failed', "Seedream's input check rejected a reference.", 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
]

describe('image family error rules', () => {
  it('maps each fixture body to a sentence with an action', () => {
    for (const family of FAMILIES) {
      const rules = findImagePreset(family.presetId)?.errors ?? []

      for (const [raw, title, kind] of family.rows) {
        const friendly = friendlyError({ raw, rules, httpRules: HTTP_RULES })

        expect(friendly.title, `${family.presetId}: ${raw}`).toBe(title)
        expect(friendly.kind, `${family.presetId}: ${raw}`).toBe(kind)
        expect(friendly.hint, `${family.presetId}: ${raw}`).toBeTruthy()
      }
    }
  })
})
