import type { Rule } from '../../../provider-errors/types'
import { IMAGE_COMMON_ERRORS } from '../../common/image-errors'

export const GEMINI_ERRORS: readonly Rule[] = [
  {
    match: /safety|blocked because/i,
    title: 'Gemini blocked the prompt for safety.',
    hint: 'Change the prompt and try again.',
    kind: 'content',
  },
  {
    match: /prohibited/i,
    title: 'Gemini does not allow this prompt.',
    hint: 'Remove the prohibited request and try again.',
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
      /(?:image|request|payload).*(?:too large|exceeds)|(?:too large|exceeds).*(?:image|request|payload)/i,
    title: 'The reference images are too large.',
    hint: 'Use fewer or smaller files.',
    kind: 'input',
  },
  {
    match:
      /(?:resolution|aspect|size).*(?:invalid|not supported|unsupported)|(?:invalid|not supported|unsupported).*(?:resolution|aspect|size)/i,
    title: 'Gemini does not accept this image size or ratio.',
    hint: 'Pick another resolution or ratio.',
    kind: 'input',
  },
  ...IMAGE_COMMON_ERRORS,
]
