import 'server-only'

import { isNil } from 'lodash-es'

/**
 * Raw provider errors keyed by a bracketed prompt marker.
 */
const MOCK_FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  'storage-off':
    'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin',
}

/**
 * Fixture marker found in a mock submit body, or null.
 */
export function mockFailureMarker(bodyText: string): string | null {
  const found = Object.keys(MOCK_FAILURE_MESSAGES).find((key) => {
    return bodyText.includes(`[${key}]`)
  })

  return found ?? null
}

/**
 * Raw error text for a failed mock job, or the generic mock failure.
 */
export function mockFailureMessage(id: string): string {
  const key = Object.keys(MOCK_FAILURE_MESSAGES).find((candidate) => {
    return id.startsWith(`mockfail-${candidate}-`)
  })

  if (isNil(key)) {
    return 'Mock failure'
  }

  return MOCK_FAILURE_MESSAGES[key] ?? 'Mock failure'
}
