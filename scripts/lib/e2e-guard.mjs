import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * Mirrors src/core/constants.ts, tests/e2e-guard.test.ts keeps the two equal.
 */
export const E2E_FAST_MARKER = '__UPAI_E2E_FAST_TIMINGS__'

/**
 * Env names that must never reach a release build.
 */
const BLOCKED_ENV_NAMES = [
  'NEXT_PUBLIC_E2E_FAST',
  'NEXT_PUBLIC_E2E_BUILD',
  'E2E',
  'E2E_FAST',
  'E2E_SLOW_MEDIA_MS',
  'E2E_CAN_CHOOSE_FILES',
  'E2E_TOOL_FAIL',
  'E2E_MODEL_DOWNLOAD',
  'E2E_TOOL_FRAME_HOLD_MS',
  'E2E_TOOL_RUN_HOLD_MS',
]

/**
 * Fails when an e2e flag or a mock provider is set for a release build.
 * Any name ending `_MOCK` counts, mock providers never ship.
 */
export function assertNoE2eEnv(env) {
  const offenders = Object.keys(env)
    .filter((name) => {
      return BLOCKED_ENV_NAMES.includes(name) || name.endsWith('_MOCK')
    })
    .sort()

  if (offenders.length > 0) {
    throw new Error(`Release build refuses e2e env: ${offenders.join(', ')}`)
  }
}

/**
 * Fails when the fast marker leaked into a built script.
 * Receives the path and text of every built file, prints each offender.
 */
export function assertNoFastMarker(entries) {
  const offenders = entries
    .filter((entry) => {
      return entry.text.includes(E2E_FAST_MARKER)
    })
    .map((entry) => {
      return entry.file
    })

  if (offenders.length > 0) {
    throw new Error(`Release build contains the e2e fast marker in:\n${offenders.join('\n')}`)
  }
}

/**
 * Build record written next to an e2e build, read before a skipped build runs.
 */
export function fastRecord(env) {
  return {
    clientFast: env.NEXT_PUBLIC_E2E_FAST === '1' && env.NEXT_PUBLIC_E2E_BUILD === '1',
    serverFast: env.E2E_FAST === '1',
    timeScale: env.NEXT_PUBLIC_E2E_TIME_SCALE,
    builtAt: new Date().toISOString(),
  }
}

/**
 * Writes the fast build record into `nextDir`.
 * @internal Called from the checks workflow through a dynamic import string.
 */
export async function writeFastRecord(nextDir, env) {
  const file = path.join(nextDir, 'e2e-fast.json')

  await fs.writeFile(file, `${JSON.stringify(fastRecord(env), null, 2)}\n`)
}

/**
 * Fails when the built client fast flag or time scale disagrees with the run.
 * Per-case server overrides never reach this ambient value.
 */
export function assertFastBuildMatches(record, harnessFast, timeScale) {
  if (record === null || typeof record !== 'object' || typeof record.clientFast !== 'boolean') {
    throw new Error(
      'E2E_SKIP_BUILD=1 needs .next/e2e-fast.json. Rebuild with pnpm e2e or pnpm build.',
    )
  }

  if (record.clientFast !== harnessFast) {
    throw new Error(
      `Build client fast=${String(record.clientFast)} but this run uses E2E_FAST=${String(harnessFast)}. Rebuild or set E2E_FAST to match.`,
    )
  }

  if (record.timeScale !== String(timeScale)) {
    throw new Error(
      `Build time scale=${String(record.timeScale)} but this run uses ${String(timeScale)}. Rebuild or set E2E_TIME_SCALE to match.`,
    )
  }
}
