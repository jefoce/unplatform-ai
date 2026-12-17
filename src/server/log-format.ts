import 'server-only'

import { isNonEmptyString } from '@/core/guards'

/**
 * Query params that may carry a prompt or a credential.
 */
const SENSITIVE_PARAMS = new Set([
  'token',
  'key',
  'apikey',
  'api_key',
  'secret',
  'password',
  'cookie',
  'prompt',
  'session',
  'authorization',
])

const PROMPT_VALUE = /\bprompt=[^\n]*/gi
const NAMED_SECRET = /\b(token|key|apikey|api_key|secret|password|cookie)=[^\s&"']+/gi
const BEARER_TOKEN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi
const PROVIDER_KEY = /\bsk-[A-Za-z0-9_-]{8,}/g
const SECRET_HEADER = /\b(cookie|authorization)\s*:\s*[^\n]+/gi

/**
 * Removes inline prompts and credentials from a log field.
 */
export function redactLogText(value: string): string {
  return value
    .replaceAll(PROMPT_VALUE, 'prompt=[redacted]')
    .replaceAll(NAMED_SECRET, (_match, name: string) => {
      return `${name}=[redacted]`
    })
    .replaceAll(BEARER_TOKEN, 'Bearer [redacted]')
    .replaceAll(PROVIDER_KEY, '[redacted-key]')
    .replaceAll(SECRET_HEADER, (_match, name: string) => {
      return `${name}: [redacted]`
    })
}

/**
 * Removes sensitive query params from a logged URL.
 */
function redactLogUrl(value: string): string {
  try {
    const url = new URL(value, 'http://localhost')

    for (const name of [...url.searchParams.keys()]) {
      if (SENSITIVE_PARAMS.has(name.toLowerCase())) {
        url.searchParams.set(name, 'redacted')
      }
    }

    if (value.startsWith('http')) {
      return url.toString()
    }

    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return redactLogText(value)
  }
}

export interface ClientErrorFields {
  message: string
  stack?: string
  url: string
}

export interface ClientErrorLog {
  message: string
  stack?: string
  url: string
}

/**
 * Field allowlist for the client error log. Anything else is dropped,
 * so a prompt or a credential in the body never reaches a log line.
 */
export function clientErrorLog(input: ClientErrorFields): ClientErrorLog {
  const logged: ClientErrorLog = {
    message: redactLogText(input.message),
    url: redactLogUrl(input.url),
  }

  if (isNonEmptyString(input.stack)) {
    logged.stack = redactLogText(input.stack)
  }

  return logged
}
