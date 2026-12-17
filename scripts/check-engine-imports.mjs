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
 * Every import specifier a module names at runtime.
 * JSDoc `@typedef {import(...)}` comments are type-only, not a module edge.
 */
function specifiers(file) {
  const text = fs
    .readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\/\/[^\n]*/gu, '')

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
 * Package name of a bare specifier, scope included.
 */
function packageName(spec) {
  const parts = spec.split('/')

  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

/**
 * Every bare package the engine modules import, sorted and unique.
 */
export function enginePackageNames(root) {
  const names = new Set()

  for (const file of engineModules(root)) {
    for (const spec of specifiers(file)) {
      if (isBuiltin(spec) || spec.startsWith('.')) {
        continue
      }

      names.add(packageName(spec))
    }
  }

  return [...names].sort()
}

/**
 * Bare engine packages missing from a built server's node_modules.
 */
export function enginePackageFailures(root, standalone) {
  const modules = path.join(standalone, 'node_modules')

  return enginePackageNames(root)
    .filter((name) => {
      return !fs.existsSync(path.join(modules, name))
    })
    .map((name) => {
      return `${name} is missing from ${path.relative(root, modules)}`
    })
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

/**
 * Cycles between copied engine modules, as `a.mjs -> b.mjs -> a.mjs`.
 * A cycle breaks module init order in the child, where the copy has no bundler.
 */
export function engineCycleFailures(root) {
  const modules = new Set(engineModules(root))
  const edges = new Map()

  for (const file of modules) {
    const targets = specifiers(file)
      .filter((spec) => {
        return spec.startsWith('.')
      })
      .map((spec) => {
        return path.resolve(path.dirname(file), spec)
      })
      .filter((target) => {
        return modules.has(target)
      })

    edges.set(file, targets)
  }

  const failures = []
  const done = new Set()
  const visiting = new Set()
  const stack = []

  function visit(file) {
    if (done.has(file)) {
      return
    }

    if (visiting.has(file)) {
      const start = stack.indexOf(file)
      const cycle = [...stack.slice(start), file].map((entry) => {
        return path.relative(root, entry)
      })

      failures.push(cycle.join(' -> '))

      return
    }

    visiting.add(file)
    stack.push(file)

    for (const next of edges.get(file) ?? []) {
      visit(next)
    }

    stack.pop()
    visiting.delete(file)
    done.add(file)
  }

  for (const file of modules) {
    visit(file)
  }

  return failures
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const importFailures = engineImportFailures(ROOT)
  const cycleFailures = engineCycleFailures(ROOT)
  const standalone = path.join(ROOT, '.next/standalone')
  const isBuilt = fs.existsSync(path.join(standalone, 'server.js'))
  const packageFailures = isBuilt ? enginePackageFailures(ROOT, standalone) : []

  if (importFailures.length > 0 || cycleFailures.length > 0 || packageFailures.length > 0) {
    for (const failure of importFailures) {
      console.error(`BAD IMPORT ${failure}`)
    }

    for (const failure of cycleFailures) {
      console.error(`IMPORT CYCLE ${failure}`)
    }

    for (const failure of packageFailures) {
      console.error(`MISSING PACKAGE ${failure}`)
    }

    process.exit(1)
  }

  console.log('[check-engine-imports] all imports are builtins, packages or copied modules')
}
