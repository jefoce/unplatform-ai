#!/usr/bin/env node
import fs from 'node:fs'
import { createRequire, isBuiltin } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/gu
const require = createRequire(import.meta.url)

/**
 * Every `.mjs` engine module under `src/server/tools`.
 */
function engineModules(root) {
  const tools = path.join(root, 'src', 'server', 'tools')

  return fs
    .readdirSync(tools, { recursive: true, encoding: 'utf8' })
    .map((file) => {
      return path.join(tools, file)
    })
    .filter((file) => {
      return file.endsWith('.mjs') && fs.statSync(file).isFile()
    })
}

/**
 * Every import specifier a module names.
 */
function specifiers(file) {
  const text = fs.readFileSync(file, 'utf8')

  return [...text.matchAll(SPECIFIER)].map((match) => {
    return match[1]
  })
}

/**
 * True when the specifier resolves as an installed package.
 */
function isPackage(spec) {
  try {
    require.resolve(spec)
    return true
  } catch {
    try {
      import.meta.resolve(spec)
      return true
    } catch {
      return false
    }
  }
}

/**
 * True when the specifier points at a `.mjs` file copied into engines/.
 */
function isCopiedModule(root, file, spec) {
  const tools = path.join(root, 'src', 'server', 'tools')
  const target = path.resolve(path.dirname(file), spec)
  const relative = path.relative(tools, target)

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return false
  }

  return target.endsWith('.mjs') && fs.existsSync(target) && fs.statSync(target).isFile()
}

/**
 * Import failures for one engine tree.
 * Every import must be a builtin, a package or a relative `.mjs` copied to engines/.
 */
export function engineImportFailures(root) {
  return engineModules(root).flatMap((file) => {
    return specifiers(file).flatMap((spec) => {
      if (isBuiltin(spec)) {
        return []
      }

      if (spec.startsWith('.')) {
        return isCopiedModule(root, file, spec)
          ? []
          : [`${path.relative(root, file)} imports ${spec}`]
      }

      return isPackage(spec) ? [] : [`${path.relative(root, file)} imports ${spec}`]
    })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failures = engineImportFailures(ROOT)

  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`BAD IMPORT ${failure}`)
    }

    process.exit(1)
  }

  console.log('[check-engine-imports] all imports are builtins, packages or copied modules')
}
