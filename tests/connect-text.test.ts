import { describe, expect, it } from 'vitest'

import type { CreditsInfo, SecretKeyStatus } from '@/core/types'
import { keyActions, keyLine } from '@/features/settings/connect-text'

const NOW = Date.parse('2026-12-25T12:00:00Z')
const SAVED: SecretKeyStatus = { set: true, source: 'keychain', hint: 'abcd' }
const MISSING: SecretKeyStatus = { set: false, source: null, hint: null }

function credits(fields: Partial<CreditsInfo>): CreditsInfo {
  return {
    balance: null,
    keyLimitRemaining: null,
    keyLimit: null,
    keyExpiresAt: null,
    usageDaily: null,
    usageMonthly: null,
    localSpent: 0,
    localSpentUnknown: 0,
    source: 'key',
    fetchedAt: '',
    isReachable: true,
    isKeyRefused: false,
    ...fields,
  }
}

function canConnect(status: SecretKeyStatus, fields: Partial<CreditsInfo>): boolean {
  return keyActions({ status, credits: credits(fields), now: NOW, isBlocked: false }).canConnect
}

describe('OpenRouter key in Settings', () => {
  it('shows what is left and when the key ends', () => {
    const info = credits({ keyLimitRemaining: 7.2, keyExpiresAt: '2027-01-23T11:00:00Z' })

    expect(keyLine({ status: SAVED, credits: info, now: NOW })).toBe(
      'Connected, $7.20 left on this key, ends in 29 days',
    )

    expect(keyLine({ status: SAVED, credits: undefined, now: NOW })).toBe('Connected')
  })

  it('offers a new key only when there is none, or the old one ends or is refused', () => {
    expect(canConnect(MISSING, {})).toBe(true)
    expect(canConnect(SAVED, {})).toBe(false)
    expect(canConnect(SAVED, { keyExpiresAt: '2027-01-23T11:00:00Z' })).toBe(false)
    expect(canConnect(SAVED, { keyExpiresAt: '2026-12-27T11:00:00Z' })).toBe(true)
    expect(canConnect(SAVED, { error: 'OpenRouter 401', isKeyRefused: true })).toBe(true)
    expect(canConnect(SAVED, { error: 'OpenRouter 401' })).toBe(false)
    expect(canConnect(SAVED, { error: 'offline', isReachable: false })).toBe(false)
  })

  it('changes nothing while it waits or when the environment sets the key', () => {
    const none = { canConnect: false, canDisconnect: false }
    const fixed: SecretKeyStatus = { ...SAVED, source: 'env' }

    expect(keyActions({ status: SAVED, credits: undefined, now: NOW, isBlocked: true })).toEqual(
      none,
    )

    expect(keyActions({ status: fixed, credits: undefined, now: NOW, isBlocked: false })).toEqual(
      none,
    )
  })
})
