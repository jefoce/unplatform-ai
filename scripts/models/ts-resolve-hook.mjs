import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Resolve hook for the app TypeScript modules.
 * Appends `.ts` to a relative specifier the bundler resolves without an extension.
 */
export async function resolve(specifier, context, nextResolve) {
  if (!specifier.startsWith('.') || context.parentURL === undefined) {
    return nextResolve(specifier, context)
  }

  const candidate = new URL(`${specifier}.ts`, context.parentURL)

  if (!existsSync(fileURLToPath(candidate))) {
    return nextResolve(specifier, context)
  }

  return nextResolve(candidate.href, context)
}
