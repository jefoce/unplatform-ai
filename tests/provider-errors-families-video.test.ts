import { describe, expect, it } from 'vitest'

import { findPreset } from '../src/core/presets'
import { friendlyError } from '../src/core/provider-errors'
import { OPENROUTER_DESCRIPTOR } from '../src/core/providers/openrouter'

const HTTP_RULES = OPENROUTER_DESCRIPTOR.httpRules

const REF = 'The request has too many or too large reference files.'
const UNSUPPORTED = 'The model cannot read one of the input files.'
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
    presetId: 'flux-3-1-video',
    rows: [
      ['safety_tolerance flagged the prompt', 'FLUX moderation blocked this request.', 'content'],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      ['invalid duration', 'FLUX does not accept this duration or resolution.', 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'gemini-omni-1.2-flash',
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
      ['invalid aspect', 'Gemini does not accept this duration or resolution.', 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'minimax-h3',
    rows: [
      ['content_moderation flagged', 'MiniMax content check flagged this request.', 'content'],
      ['a copyright claim was raised', COPYRIGHT, 'copyright'],
      ['unsupported resolution', 'MiniMax does not accept this duration or resolution.', 'input'],
      ['too many reference images', REF, 'input'],
      ['unsupported image format', UNSUPPORTED, 'input'],
      ['rate limit reached', BUSY, 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'seedance-2.5-flash',
    rows: [
      [
        'InputTextSensitiveContentDetected',
        "Seedance's content check flagged your prompt.",
        'content',
      ],
      [
        'InputImageSensitiveContentDetected',
        "Seedance's content check flagged a reference image.",
        'content',
      ],
      [
        'OutputVideoSensitiveContentDetected',
        "The finished video was blocked by Seedance's content check.",
        'content',
      ],
      [
        'InputImageSensitiveContentDetected.PolicyViolation',
        'Your image may be copyrighted.',
        'copyright',
      ],
      ['InvalidParameter.Duration', 'Seedance rejected a setting: Duration.', 'input'],
      ['too many reference images', REF, 'input'],
      ['InvalidImageURL.InvalidFormat', 'Seedance could not read one of the images.', 'input'],
      ['RateLimitExceeded', 'Seedance is busy right now.', 'busy'],
      ['insufficient credits', CREDITS, 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
  {
    presetId: 'happywan',
    rows: [
      [
        'DataInspectionFailed',
        "Wan's content check flagged your prompt or a reference.",
        'content',
      ],
      [
        'output data DataInspectionFailed',
        "The finished video was blocked by Wan's content check.",
        'content',
      ],
      ['IPInfringementSuspect', 'Your prompt or references may be copyrighted.', 'copyright'],
      ['InvalidParameter.Duration', 'Wan rejected a setting: Duration.', 'input'],
      ['InvalidFile.Size', 'A reference file is too large for Wan.', 'input'],
      ['InvalidFile.Format', 'Wan does not accept one of the file formats.', 'input'],
      ['Throttling', 'Wan is busy right now.', 'busy'],
      ['Arrearage', "The provider refused the request on OpenRouter's side.", 'account'],
      ['request timed out', TIMEOUT, 'provider'],
      ['503 no provider', DOWN, 'provider'],
    ],
  },
]

describe('video family error rules', () => {
  it('maps each fixture body to a sentence with an action', () => {
    for (const family of FAMILIES) {
      const rules = findPreset(family.presetId)?.errors ?? []

      for (const [raw, title, kind] of family.rows) {
        const friendly = friendlyError({ raw, rules, httpRules: HTTP_RULES })

        expect(friendly.title, `${family.presetId}: ${raw}`).toBe(title)
        expect(friendly.kind, `${family.presetId}: ${raw}`).toBe(kind)
        expect(friendly.hint, `${family.presetId}: ${raw}`).toBeTruthy()
      }
    }
  })

  it('keeps the provider message with a generic prefix for unknown text', () => {
    const raw = 'Something the family does not know'

    const friendly = friendlyError({
      raw,
      rules: findPreset('flux-3-1-video')?.errors ?? [],
      httpRules: HTTP_RULES,
    })

    expect(friendly.title).toBe('Generation failed')
    expect(friendly.kind).toBe('unknown')
    expect(friendly.hint).toBe(raw)
  })
})
