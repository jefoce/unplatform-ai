import 'server-only'

import { isNil } from 'lodash-es'

import type { ProviderKindId } from '@/core/providers/types'

export type ProviderErrorKind =
  | 'no_key'
  | 'auth'
  | 'credits'
  | 'not_found'
  | 'rate_limit'
  | 'timeout'
  | 'charged_unknown'
  | 'server'
  | 'url_input'
  | 'input'
  | 'content'
  | 'unknown'

export interface ProviderErrorParams {
  providerId: ProviderKindId
  kind: ProviderErrorKind
  message: string
  storedMessage: string
  status: number
  code: string | null
  displayText?: string
}

export class ProviderError extends Error {
  constructor(params: ProviderErrorParams) {
    const { providerId, kind, message, storedMessage, status, code, displayText } = params

    super(message)
    this.name = 'ProviderError'
    this.providerId = providerId
    this.kind = kind
    this.storedMessage = storedMessage
    this.status = status
    this.code = code
    this.displayText = displayText ?? formatDisplayText({ message, status, code })
  }

  readonly providerId: ProviderKindId
  readonly kind: ProviderErrorKind
  readonly storedMessage: string
  readonly status: number
  readonly code: string | null
  readonly displayText: string
}

interface DisplayTextParams {
  message: string
  status: number
  code: string | null
}

/**
 * Keeps a provider code once, but never repeats the HTTP status.
 */
function formatDisplayText(params: DisplayTextParams): string {
  const { message, status, code } = params
  const text = message === '' ? `HTTP ${status}` : message
  const isCodeUseful = !isNil(code) && code !== '' && code !== String(status)

  if (isCodeUseful) {
    return `${code}: ${text}`
  }

  return text
}

/** Stored provider HTTP status, absent for app or network failures. */
export function providerStatusOf(error: unknown): number | undefined {
  if (error instanceof ProviderError) {
    return error.status
  }

  return undefined
}
