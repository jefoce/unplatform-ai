import 'server-only'

import { isMockMode } from '../config/mock-mode'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])
const TEST_HOST_SUFFIXES = ['.invalid', '.test', '.example.com'] as const

function isTestHost(host: string): boolean {
  if (host === 'example.com') {
    return true
  }

  return TEST_HOST_SUFFIXES.some((suffix) => {
    return host.endsWith(suffix)
  })
}

interface AssertMockOnlyParams {
  url: string
  provider: string
}

function isTestRun(): boolean {
  return isMockMode() || process.env.E2E === '1'
}

/**
 * Throws when a mock or e2e run tries to reach a real provider.
 * Loopback and reserved test hosts stay allowed because the fakes live there.
 */
export function assertMockOnly(params: AssertMockOnlyParams): void {
  const { url, provider } = params

  if (!isTestRun()) {
    return
  }

  const host = new URL(url).hostname

  if (LOOPBACK_HOSTS.has(host) || isTestHost(host)) {
    return
  }

  throw new Error(`Blocked a real ${provider} request to ${host} in a mock run`)
}
