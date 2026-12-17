import type { Rule } from '../../../provider-errors/types'
import { VIDEO_COMMON_ERRORS } from '../../common/video-errors'

export const GEMINI_VIDEO_ERRORS: readonly Rule[] = [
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
