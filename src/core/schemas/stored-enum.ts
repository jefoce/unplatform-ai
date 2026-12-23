import { z, type ZodType } from 'zod'

import { isOneOf } from '../guards'

export const UNKNOWN_STORED_ENUM = 'unknown' as const

/**
 * Enum read from a stored record, mapping a future string value to 'unknown'.
 * Other types still fail parse so corrupt records stay skipped.
 */
export function storedEnum<const T extends readonly [string, ...string[]]>(
  values: T,
): ZodType<T[number] | typeof UNKNOWN_STORED_ENUM> {
  return z.string().transform((value): T[number] | typeof UNKNOWN_STORED_ENUM => {
    if (isOneOf(values, value)) {
      return value
    }

    return UNKNOWN_STORED_ENUM
  })
}
