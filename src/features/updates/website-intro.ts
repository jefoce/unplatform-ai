import { z } from 'zod'

import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

const SeenSchema = z.boolean()

const INTRO_PARAM = 'website-intro'

export interface WebsiteIntroParams {
  hasSeen: boolean
  isDemo: boolean
  isE2eBuild: boolean
  isRequested: boolean
}

/**
 * True when the first-open website toast should appear.
 */
export function shouldShowWebsiteIntro(params: WebsiteIntroParams): boolean {
  const { hasSeen, isDemo, isE2eBuild, isRequested } = params

  if (hasSeen || isDemo) {
    return false
  }

  if (isE2eBuild && !isRequested) {
    return false
  }

  return true
}

export function hasSeenWebsiteIntro(): boolean {
  return readLocal(STORAGE_KEYS.websiteIntroShown, SeenSchema).value === true
}

/**
 * Marks the toast as seen, so a dismissal or timeout stops it too.
 */
export function markWebsiteIntroSeen(): void {
  writeLocal(STORAGE_KEYS.websiteIntroShown, true)
}

export function isWebsiteIntroRequested(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  return new URLSearchParams(window.location.search).has(INTRO_PARAM)
}

export function isE2eBuild(): boolean {
  return process.env.NEXT_PUBLIC_E2E_BUILD === '1'
}
