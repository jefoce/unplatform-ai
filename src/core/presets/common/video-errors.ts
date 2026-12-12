import type { Rule } from '../../provider-errors/types'

/**
 * Categories every video provider shares. Each family rule wins first.
 */
export const VIDEO_COMMON_ERRORS: readonly Rule[] = [
  {
    match: /copyright|IP(?:Infringement|Removal)|trademark/i,
    title: 'The request uses material the provider blocks.',
    hint: 'Remove brands, known characters or known works.',
    kind: 'copyright',
  },
  {
    match:
      /(?:too many|maximum(?: number of)?).*(?:reference|image|video|input)|(?:reference|image|video).*(?:too many|maximum)|(?:reference|file).*(?:too large|exceeds)/i,
    title: 'The request has too many or too large reference files.',
    hint: 'Remove or shrink references, then try again.',
    kind: 'input',
  },
  {
    match:
      /unsupported (?:input|image|video|audio|format|mime)|invalid (?:image|video|audio) (?:format|url)|could not (?:read|decode)/i,
    title: 'The model cannot read one of the input files.',
    hint: 'Use a supported image, video or audio format.',
    kind: 'input',
  },
  {
    match: /insufficient (?:credits|balance)|out of credits|quota exceeded|payment required|402/i,
    title: 'Not enough OpenRouter credits.',
    hint: 'Top up on openrouter.ai, then try again.',
    kind: 'account',
  },
  {
    match: /rate limit|too many requests|queue|overloaded/i,
    title: 'Too many requests to OpenRouter.',
    hint: 'Wait a minute and try again.',
    kind: 'busy',
    retry: true,
  },
  {
    match: /timeout|timed out|took too long/i,
    title: 'The model took too long to respond.',
    hint: 'Try again.',
    kind: 'provider',
    retry: true,
  },
  {
    match: /provider (?:is )?(?:down|unavailable)|no provider|502|503|504/i,
    title: 'The model is down right now.',
    hint: 'Try again later.',
    kind: 'provider',
    retry: true,
  },
]
