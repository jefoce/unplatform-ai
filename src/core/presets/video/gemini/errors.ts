import type { Rule } from '../../../provider-errors/types'
import { VIDEO_COMMON_ERRORS } from '../../common/video-errors'

function normalizedText(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Google AI Studio rejects the project when storage is off. Ignore case and punctuation.
 */
function isStorageOffRejection(raw: string): boolean {
  const text = normalizedText(raw)

  if (text.includes('storage is off for this project')) {
    return true
  }

  return text.includes('storage is off') && text.includes('aistudio google com logs')
}

export const GEMINI_VIDEO_ERRORS: readonly Rule[] = [
  {
    match: isStorageOffRejection,
    title: 'Google rejected the request (project storage is off)',
    hint: "If you use your own Google key in OpenRouter, turn storage on at aistudio.google.com/logs. Otherwise this is on the provider's side: try again later or pick another model.",
    kind: 'provider',
    retry: true,
  },
  {
    match: /safety|blocked because|prohibited/i,
    title: 'Gemini blocked the prompt for safety.',
    hint: 'Change the prompt and try again.',
    kind: 'content',
  },
  {
    match: /recitation/i,
    title: 'Gemini blocked the result as copied material.',
    hint: 'Change the prompt or references.',
    kind: 'copyright',
  },
  {
    match:
      /(?:duration|resolution|aspect).*(?:invalid|not supported|unsupported)|(?:invalid|not supported|unsupported).*(?:duration|resolution|aspect)/i,
    title: 'Gemini does not accept this duration or resolution.',
    hint: 'Pick another duration or resolution.',
    kind: 'input',
  },
  {
    match: /rate limit|too many requests/i,
    title: 'Too many requests to OpenRouter.',
    hint: 'Wait a minute and try again.',
    kind: 'busy',
    retry: true,
  },
  {
    match: /provider (?:is )?(?:down|unavailable)|no provider|502|503|504/i,
    title: 'The model is down right now.',
    hint: 'Try again later.',
    kind: 'provider',
    retry: true,
  },
  ...VIDEO_COMMON_ERRORS,
]
