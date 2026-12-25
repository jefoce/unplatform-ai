import { isNil } from 'lodash-es'

import type { RuleResult, ValidationResult } from './common'

export interface VideoValidationReasons {
  provider: string | null
  reference: string | null
  settings: string | null
  prompt: string | null
  frames: string | null
  references: string | null
  mentions: string | null
  limit: string | null

  /**
   * Why no clip can be sent right now. Only an edit sets it.
   */
  clipLimit?: string | null
}

/**
 * Full validation with the first reason of each blocking kind.
 */
export interface VideoInputDetails {
  validation: ValidationResult
  reasons: VideoValidationReasons
}

export function emptyReasons(): VideoValidationReasons {
  return {
    provider: null,
    reference: null,
    settings: null,
    prompt: null,
    frames: null,
    references: null,
    mentions: null,
    limit: null,
  }
}

export function firstError(result: RuleResult | null): string | null {
  if (isNil(result)) {
    return null
  }

  return result.errors[0] ?? null
}
