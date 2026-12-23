import type { Dict } from './utility-types'

interface FastTimingParams {
  name: string
  normal: number
  fast: number
  env?: Dict<string | undefined>
}

/**
 * Release build preparation scans the bundle for this string.
 */
export const E2E_FAST_MARKER = '__UPAI_E2E_FAST_TIMINGS__'

/**
 * True only when Next inlined both public e2e build flags.
 */
export const IS_INLINED_E2E =
  process.env.NEXT_PUBLIC_E2E_FAST === '1' && process.env.NEXT_PUBLIC_E2E_BUILD === '1'

/**
 * True when the server mock gate or an inlined e2e build selects fast timings.
 */
export function isFastTiming(env: Dict<string | undefined>, isInlinedE2e: boolean): boolean {
  const isServerE2E = env.E2E === '1' && env.E2E_FAST === '1' && env.OPENROUTER_MOCK === '1'
  const isEnvBuild = env.NEXT_PUBLIC_E2E_FAST === '1' && env.NEXT_PUBLIC_E2E_BUILD === '1'

  return env.E2E_FAST !== '0' && (isServerE2E || isInlinedE2e || isEnvBuild)
}

/**
 * Picks the normal or the e2e fast value for one timing or bound constant.
 * E2E_FAST=0 forces normal before the mock gate or the build flag.
 * E2E_<NAME>_MS overrides both behind the same gate.
 */
export function fastTiming(params: FastTimingParams): number {
  const { name, normal, fast, env = process.env } = params

  if (!isFastTiming(env, IS_INLINED_E2E)) {
    return normal
  }

  const override = env[`E2E_${name}_MS`]

  if (Boolean(override) && Number.isFinite(Number(override))) {
    return Number(override)
  }

  // A runtime check keeps the marker in an e2e bundle, a release build drops it.
  // Timing values are always finite, so this never throws.
  if (IS_INLINED_E2E && !Number.isFinite(fast)) {
    throw new Error(E2E_FAST_MARKER)
  }

  return fast
}
