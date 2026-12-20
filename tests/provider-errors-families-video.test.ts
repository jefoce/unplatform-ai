import { describe, expect, it } from 'vitest'

import { findPreset } from '../src/core/presets'
import { friendlyError, recordFriendlyError } from '../src/core/provider-errors'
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

const STORAGE_OFF_RAW =
  'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin'

const STORAGE_OFF_TITLE = 'Google rejected the request (project storage is off)'

const STORAGE_OFF_HINT =
  "If you use your own Google key in OpenRouter, turn storage on at aistudio.google.com/logs. Otherwise this is on the provider's side: try again later or pick another model."

const safetyRawLegacy = 'The prompt was blocked because of safety'

function rulesOf(presetId: string) {
  return findPreset(presetId)?.errors ?? []
}

describe('Gemini storage-off rejection', () => {
  it('maps the Google AI Studio storage-off text to a provider error with the full hint', () => {
    const friendly = friendlyError({
      raw: STORAGE_OFF_RAW,
      rules: rulesOf('gemini-omni-1.2-flash'),
      httpRules: HTTP_RULES,
    })

    expect(friendly.title).toBe(STORAGE_OFF_TITLE)
    expect(friendly.hint).toBe(STORAGE_OFF_HINT)
    expect(friendly.kind).toBe('provider')
    expect(friendly.retry).toBe(true)
    expect(friendly.raw).toBe(STORAGE_OFF_RAW)
  })

  it('matches case and punctuation variants of the storage-off text', () => {
    const variants = [
      'storage is off for this project',
      'STORAGE IS OFF FOR THIS PROJECT!',
      'Storage-is-off-for-this-project - visit www.aistudio.google.com/logs',
      'Storage is off, for this project: update storage settings.',
      'Storage is off for this project... contact your project admin',
    ]

    for (const raw of variants) {
      const friendly = friendlyError({
        raw,
        rules: rulesOf('gemini-omni-1.2-flash'),
        httpRules: HTTP_RULES,
      })

      expect(friendly.title, raw).toBe(STORAGE_OFF_TITLE)
      expect(friendly.kind, raw).toBe('provider')
      expect(friendly.raw, raw).toBe(raw)
    }
  })

  it('keeps existing mappings for non-matching Gemini errors and non-Gemini presets', () => {
    const safetyRaw = 'The prompt was blocked because of safety'

    expect(
      friendlyError({
        raw: safetyRaw,
        rules: rulesOf('gemini-omni-1.2-flash'),
        httpRules: HTTP_RULES,
      }).title,
    ).toBe('Gemini blocked the prompt for safety.')

    const other = friendlyError({
      raw: STORAGE_OFF_RAW,
      rules: rulesOf('seedance-2.5-flash'),
      httpRules: HTTP_RULES,
    })

    expect(other.title).toBe('Generation failed')
    expect(other.kind).toBe('unknown')
    expect(other.hint).toBe(STORAGE_OFF_RAW)
  })

  it('applies the rule to a stored Gemini video record and keeps legacy mappings', () => {
    const friendly = recordFriendlyError({
      kind: 'video',
      presetId: 'gemini-omni-1.2-flash',
      provider: 'openrouter',
      raw: STORAGE_OFF_RAW,
    })

    expect(friendly.title).toBe(STORAGE_OFF_TITLE)
    expect(friendly.hint).toBe(STORAGE_OFF_HINT)
    expect(friendly.raw).toBe(STORAGE_OFF_RAW)

    const legacy = recordFriendlyError({
      kind: 'video',
      presetId: 'gemini-omni-1.2-flash',
      provider: 'openrouter',
      raw: safetyRawLegacy,
    })

    expect(legacy.title).toBe('Gemini blocked the prompt for safety.')
  })
})
