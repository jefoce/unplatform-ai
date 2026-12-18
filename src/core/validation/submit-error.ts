import { isNil } from 'lodash-es'

import type { FriendlyError } from '../provider-errors/types'

export const SUBMIT_ERROR_ORDER = [
  'provider',
  'reference',
  'settings',
  'prompt',
  'frames',
  'references',
  'mentions',
  'mask',
  'limit',
  'price',
  'submit',
] as const

export type SubmitErrorKind = (typeof SUBMIT_ERROR_ORDER)[number]

export type SubmitErrorReason = string | FriendlyError

export interface SubmitErrorFields {
  provider: string | null
  reference: string | null
  settings: string | null
  prompt: string | null
  frames: string | null
  references: string | null
  mentions: string | null
  mask: string | null
  limit: string | null
  price: string | null
  submit: SubmitErrorReason | null
}

const FIELD_OF_KIND = {
  provider: 'provider',
  reference: 'reference',
  settings: 'settings',
  prompt: 'prompt',
  frames: 'frames',
  references: 'references',
  mentions: 'mentions',
  mask: 'mask',
  limit: 'limit',
  price: 'price',
  submit: 'submit',
} as const satisfies Record<SubmitErrorKind, keyof SubmitErrorFields>

/**
 * First submit blocker in one declared order shared by every tab.
 */
export function resolveSubmitError(fields: SubmitErrorFields): SubmitErrorReason | undefined {
  for (const kind of SUBMIT_ERROR_ORDER) {
    const reason = fields[FIELD_OF_KIND[kind]]

    if (!isNil(reason)) {
      return reason
    }
  }

  return undefined
}
