import 'server-only'

import { setMockOpenRouterOffline } from '../providers/mock/openrouter-mock-state'

/**
 * Applies the E2E switch that makes the mock OpenRouter account look unreachable.
 */
export function setOpenRouterMockOffline(isOffline: boolean): void {
  setMockOpenRouterOffline(isOffline)
}
