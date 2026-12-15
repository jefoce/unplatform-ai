import 'server-only'

import { globalState } from '../../global-state'

interface MockReachabilityStore {
  overrides: Map<string, boolean>
  empty: Set<string>
  toolError: string | null
}

const store = globalState<MockReachabilityStore>('customMockReachability', () => {
  return { overrides: new Map(), empty: new Set(), toolError: null }
})

/**
 * Dev-only switch: makes every mock tool run fail with this raw error.
 */
export function setMockToolError(message: string | null): void {
  store.toolError = message
}

export function getMockToolError(): string | null {
  return store.toolError
}

/**
 * Dev-only switch: true forces ready, false forces unreachable.
 */
export function setMockReachable(id: string, isReachable: boolean): void {
  store.overrides.set(id, isReachable)
}

/**
 * Override for one endpoint, or null when its id suffix drives the scenario.
 */
export function mockReachable(id: string): boolean | null {
  return store.overrides.get(id) ?? null
}

/**
 * Dev-only switch that makes one reachable endpoint serve empty model lists.
 */
export function setMockServesEmpty(id: string, isServingEmpty: boolean): void {
  if (isServingEmpty) {
    store.empty.add(id)

    return
  }

  store.empty.delete(id)
}

export function mockServesEmpty(id: string): boolean {
  return store.empty.has(id)
}

/**
 * Drops every override so each id suffix drives its scenario again.
 */
export function clearMockReachability(): void {
  store.overrides.clear()
  store.empty.clear()
  store.toolError = null
}

export function __resetMockReachabilityForTests(): void {
  clearMockReachability()
}
