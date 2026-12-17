import type { Rule } from '../../provider-errors/types'

/**
 * Rules every image provider shares. HTTP 402, 429 and 5xx stay in the
 * descriptor table, and a family rule before these wins.
 */
export const IMAGE_COMMON_ERRORS: readonly Rule[] = [
  {
    match: /does not support[:\s]/i,
    title: 'This model does not support one of the settings.',
    hint: 'Remove it and try again.',
    kind: 'input',
  },
  {
    match: /unsupported (?:parameter|param|setting)|invalid parameter/i,
    title: 'This model does not support one of the settings.',
    hint: 'Remove it and try again.',
    kind: 'input',
  },
  {
    match:
      /unsupported (?:input|image|file|mime)|invalid (?:image|file) (?:format|type)|could not (?:read|decode) (?:the )?image/i,
    title: 'This model cannot read one of the input files.',
    hint: 'Use a JPEG or PNG file.',
    kind: 'input',
  },
  {
    match:
      /(?:too many|maximum(?: number of)?).*(?:reference|image|input)|(?:reference|image).*(?:too many|maximum)|(?:reference|file).*(?:too large|exceeds)/i,
    title: 'The request has too many or too large reference images.',
    hint: 'Remove or shrink references, then try again.',
    kind: 'input',
  },
  {
    match: /copyright|IP(?:Infringement|Removal)|trademark|known character/i,
    title: 'The request uses material the provider blocks.',
    hint: 'Remove brands, known characters or known works.',
    kind: 'copyright',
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
