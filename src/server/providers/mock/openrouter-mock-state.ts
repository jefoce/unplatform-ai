import 'server-only'

import { globalState } from '../../global-state'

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

export function isMockOpenRouterOffline(): boolean {
  return store.isOffline
}

export function __resetOpenRouterOfflineForTests(): void {
  store.isOffline = false
}
