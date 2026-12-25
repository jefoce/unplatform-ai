import 'server-only'

import { OPENROUTER_UNREACHABLE_REASON } from '@/core/providers/openrouter'

import { globalState } from '../../global-state'
import type { ProviderAccount } from '../types'

interface MockOpenRouterStore {
  isOffline: boolean
}

const store = globalState<MockOpenRouterStore>('openrouterMockOffline', () => {
  return { isOffline: false }
})

/**
 * E2E switch that makes the mock account look unreachable.
 */
export function setMockOpenRouterOffline(isOffline: boolean): void {
  store.isOffline = isOffline
}

function isMockOpenRouterOffline(): boolean {
  return store.isOffline
}

/**
 * Mock credits, marked unreachable while the E2E switch is on.
 */
export async function mockOpenRouterAccount(): Promise<ProviderAccount> {
  const fetchedAt = new Date().toISOString()

  if (isMockOpenRouterOffline()) {
    return {
      balance: null,
      keyLimitRemaining: null,
      keyLimit: null,
      keyExpiresAt: null,
      usageDaily: null,
      usageMonthly: null,
      source: 'mock',
      fetchedAt,
      isReachable: false,
      isKeyRefused: false,
      error: OPENROUTER_UNREACHABLE_REASON,
    }
  }

  return {
    balance: 0,
    keyLimitRemaining: 0,
    keyLimit: 0,
    keyExpiresAt: null,
    usageDaily: 0,
    usageMonthly: 0,
    source: 'mock',
    fetchedAt,
    isReachable: true,
    isKeyRefused: false,
    error: null,
  }
}

export function __resetOpenRouterOfflineForTests(): void {
  store.isOffline = false
}
