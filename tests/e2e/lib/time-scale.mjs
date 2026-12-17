const DEFAULT_TIME_SCALE = 6
const MAX_TIME_SCALE = 20

/**
 * Build and case clock scale. Defaults to 6 and clamps at 20.
 * E2E_FAST=0 and an invalid value keep the default.
 */
export function e2eTimeScale() {
  if (process.env.E2E_FAST === '0') {
    return 1
  }

  const raw = Number(process.env.E2E_TIME_SCALE ?? DEFAULT_TIME_SCALE)

  if (!Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_TIME_SCALE
  }

  return Math.min(raw, MAX_TIME_SCALE)
}
