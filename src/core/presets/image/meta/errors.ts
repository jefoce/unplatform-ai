import type { Rule } from '../../../provider-errors/types'
import { IMAGE_COMMON_ERRORS } from '../../common/image-errors'

export const META_ERRORS: readonly Rule[] = [
  {
    match: /sensitive|moderation|flagged/i,
    title: "Meta's content check flagged this request.",
    hint: 'Change the prompt or references.',
    kind: 'content',
  },
  {
    match: /invalid.*(?:image )?size|(?:image )?size.*invalid/i,
    title: 'Meta does not accept this image size.',
    hint: 'Pick another ratio.',
    kind: 'input',
  },
  ...IMAGE_COMMON_ERRORS,
]
