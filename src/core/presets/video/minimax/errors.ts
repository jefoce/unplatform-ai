import type { Rule } from '../../../provider-errors/types'
import { VIDEO_COMMON_ERRORS } from '../../common/video-errors'

export const MINIMAX_VIDEO_ERRORS: readonly Rule[] = [
  {
    match: /content[_ ]moderation|sensitive|flagged|inappropriate/i,
    title: 'MiniMax content check flagged this request.',
    hint: 'Change the prompt or references.',
    kind: 'content',
  },
  {
    match:
      /(?:duration|resolution|aspect).*(?:invalid|not supported|unsupported)|(?:invalid|not supported|unsupported).*(?:duration|resolution|aspect)/i,
    title: 'MiniMax does not accept this duration or resolution.',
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
