import 'server-only'

import { isMockMode } from '../config/mock-mode'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])

interface AssertMockOnlyParams {
  url: string
  provider: string
}

function isTestRun(): boolean {
  return isMockMode() || process.env.E2E === '1'
}

/**
 * Throws when a mock or e2e run tries to reach a real provider.
 * Loopback stays allowed because the fake servers live there.
 */
export function assertMockOnly(params: AssertMockOnlyParams): void {
  const { url, provider } = params

  if (!isTestRun()) {
    return
  }

  const host = new URL(url).hostname

  if (LOOPBACK_HOSTS.has(host)) {
    return
  }

  throw new Error(`Blocked a real ${provider} request to ${host} in a mock run`)
}
