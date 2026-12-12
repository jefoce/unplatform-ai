import type { Rule } from '../../../provider-errors/types'
import { IMAGE_COMMON_ERRORS } from '../../common/image-errors'

export const MINIMAX_ERRORS: readonly Rule[] = [
  ...IMAGE_COMMON_ERRORS,
  {
    match: /sensitive|moderation|flagged/i,
    title: "MiniMax's content check flagged this request.",
    hint: 'Change the prompt or references.',
    kind: 'content',
  },
  {
    match: /invalid.*(?:image )?size|(?:image )?size.*invalid/i,
    title: 'MiniMax does not accept this image size.',
    hint: 'Pick another resolution or ratio.',
    kind: 'input',
  },
]
