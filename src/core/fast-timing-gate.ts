import type { Dict } from './utility-types'

/**
 * True when the server mock gate or an inlined e2e build selects fast timings.
 */
export function isFastTiming(env: Dict<string | undefined>, isInlinedE2e: boolean): boolean {
  const isServerE2E = env.E2E === '1' && env.E2E_FAST === '1' && env.OPENROUTER_MOCK === '1'
  const isEnvBuild = env.NEXT_PUBLIC_E2E_FAST === '1' && env.NEXT_PUBLIC_E2E_BUILD === '1'

  return env.E2E_FAST !== '0' && (isServerE2E || isInlinedE2e || isEnvBuild)
}
