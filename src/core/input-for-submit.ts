import { omit } from 'lodash-es'

import { isNonEmptyString } from './guards'
import type { GenerationInput } from './schemas/generation-record'

/** Drop media belonging to the inactive tab. Returns a new object. */
export function inputForSubmit(input: GenerationInput): GenerationInput {
  if (input.tab === 'edit') {
    return { ...input, frames: { start: null, end: null } }
  }

  const rest = omit(input, 'editSource')

  if (input.tab !== 'frames') {
    return { ...rest, frames: { start: null, end: null } }
  }

  const hasStart = isNonEmptyString(input.frames.start)
  const end = hasStart ? input.frames.end : null

  return { ...rest, references: [], frames: { ...input.frames, end } }
}
