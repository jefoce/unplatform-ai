import { isEmpty, isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { friendlyError } from '@/core/provider-errors'
import type { FriendlyError, Rule } from '@/core/provider-errors/types'
import { providerDescriptor } from '@/core/providers/registry'
import type { ProviderKindId } from '@/core/providers/types'

import { ApiError } from './fetcher'

interface SubmitErrorParams {
  error: unknown
  rules: readonly Rule[]
  provider: ProviderKindId
  fallback?: string
}

/**
 * Plain error entry for a client-side block or a fresh-message check.
 */
export function plainError(message: string): FriendlyError {
  return { title: message, kind: 'app', retry: false, raw: message }
}

/**
 * Clickable and toast text for one friendly error.
 */
export function errorTextOf(friendly: FriendlyError): string {
  if (isNil(friendly.hint)) {
    return friendly.title
  }

  return `${friendly.title} ${friendly.hint}`
}

/**
 * Friendly error for a thrown submit failure. ApiError details become the
 * visible reason and the raw text.
 */
export function submitErrorEntry(params: SubmitErrorParams): FriendlyError {
  const { error, rules, provider, fallback = 'Request failed' } = params

  if (error instanceof ApiError) {
    const details = error.details ?? []
    let raw = error.message

    if (!isEmpty(details)) {
      raw = details.join('\n')
    }

    if (error.status >= 400 && error.status < 500) {
      const [title = error.message, ...rest] = details
      let hint: string | undefined

      if (!isEmpty(rest)) {
        hint = rest.join(' ')
      }

      return { title, hint, kind: 'input', retry: false, raw }
    }

    return friendlyError({
      raw,
      rules,
      httpCode: error.status,
      httpRules: providerDescriptor(provider).httpRules,
    })
  }

  return friendlyError({
    raw: messageOf(error, fallback),
    rules,
    httpRules: providerDescriptor(provider).httpRules,
  })
}
