// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import {
  hasSeenWebsiteIntro,
  markWebsiteIntroSeen,
  shouldShowWebsiteIntro,
  type WebsiteIntroParams,
} from '@/features/updates/website-intro'

const FIRST_OPEN: WebsiteIntroParams = {
  hasSeen: false,
  isDemo: false,
  isE2eBuild: false,
  isRequested: false,
}

beforeEach(() => {
  localStorage.clear()
})

describe('shouldShowWebsiteIntro', () => {
  it('shows on the first open', () => {
    expect(shouldShowWebsiteIntro(FIRST_OPEN)).toBe(true)
  })

  it('hides after the key is set', () => {
    expect(shouldShowWebsiteIntro({ ...FIRST_OPEN, hasSeen: true })).toBe(false)
  })

  it('hides in demo mode', () => {
    expect(shouldShowWebsiteIntro({ ...FIRST_OPEN, isDemo: true })).toBe(false)
  })

  it('hides in an e2e build unless a case requests it', () => {
    expect(shouldShowWebsiteIntro({ ...FIRST_OPEN, isE2eBuild: true })).toBe(false)
  })

  it('shows in an e2e build when requested', () => {
    expect(shouldShowWebsiteIntro({ ...FIRST_OPEN, isE2eBuild: true, isRequested: true })).toBe(
      true,
    )
  })
})

describe('website intro storage', () => {
  it('sets the key when the toast is marked', () => {
    expect(hasSeenWebsiteIntro()).toBe(false)

    markWebsiteIntroSeen()

    expect(hasSeenWebsiteIntro()).toBe(true)
  })
})
