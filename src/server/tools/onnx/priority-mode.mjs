// @ts-check

/**
 * Test-only priority mode from the environment. Off unless E2E is set.
 * @param {Record<string, string | undefined>} [env]
 * @returns {'normal' | 'below'}
 */
export function readPriorityMode(env = process.env) {
  if (env.E2E === '1' && env.E2E_ENGINE_PRIORITY === 'normal') {
    return 'normal'
  }

  return 'below'
}
