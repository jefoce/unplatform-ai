import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { toPosixRelative } from './helpers/paths'

const TOOLS_DIR = path.join(process.cwd(), 'src/server/tools')

// Engine modules the main server may import. Every other .mjs runs in the child.
const PARENT_SHARED = new Set([
  'onnx/execution-providers.mjs',
  'onnx/image-bytes.mjs',
  'onnx/image-decode.mjs',
  'onnx/model-providers.generated.mjs',
  'onnx/priority-mode.mjs',
  'onnx/tiling.mjs',
  'onnx/upscale-pixels.mjs',
  'restore/color-denoise.mjs',
  'restore/color-lab.mjs',
  'restore/face-box.mjs',
  'restore/face-detect-layout.mjs',
  'restore/face-geometry.mjs',
  'restore/face-paste.mjs',
  'restore/restore-buffers.mjs',
])

const SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/gu
const EXTENSIONS = ['.ts', '.tsx', '.mjs', '.js']

interface ImportTarget {
  specifier: string
  target: string | null
}

function listModules(): string[] {
  return fs
    .readdirSync(TOOLS_DIR, { recursive: true, encoding: 'utf8' })
    .map((file) => {
      return path.join(TOOLS_DIR, file)
    })
    .filter((file) => {
      return /\.(?:ts|tsx|mjs)$/u.test(file) && fs.statSync(file).isFile()
    })
}

function specifiers(file: string): string[] {
  const text = fs.readFileSync(file, 'utf8')

  return [...text.matchAll(SPECIFIER)].map((match) => {
    return match[1] ?? ''
  })
}

function resolveRelative(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) {
    return null
  }

  const base = path.resolve(path.dirname(from), spec)

  const candidates = [
    base,
    ...EXTENSIONS.map((extension) => {
      return `${base}${extension}`
    }),
  ]

  return (
    candidates.find((candidate) => {
      return fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    }) ?? null
  )
}

function importTargets(file: string): ImportTarget[] {
  return specifiers(file).map((specifier) => {
    return { specifier, target: resolveRelative(file, specifier) }
  })
}

function childViolation(from: string, target: string): string[] {
  if (
    !target.endsWith('.mjs') ||
    PARENT_SHARED.has(toPosixRelative(path.relative(TOOLS_DIR, target)))
  ) {
    return []
  }

  return [`${path.relative(process.cwd(), from)} reaches ${target}`]
}

function violationsFrom(entry: string): string[] {
  const violations: string[] = []
  const reached = new Set<string>()
  const stack = [entry]

  while (stack.length > 0) {
    const current = stack.pop()

    if (current === undefined) {
      break
    }

    for (const { specifier, target } of importTargets(current)) {
      if (specifier === 'onnxruntime-node') {
        violations.push(`${path.relative(process.cwd(), current)} imports onnxruntime-node`)
        continue
      }

      if (target === null || reached.has(target)) {
        continue
      }

      reached.add(target)
      violations.push(...childViolation(current, target))
      stack.push(target)
    }
  }

  return violations
}

const MODULES = listModules()

const MAIN_SERVER = MODULES.filter((file) => {
  return file.endsWith('.ts') || file.endsWith('.tsx')
})

describe('onnxruntime stays in the engine child', () => {
  it('is not reached from a module the main server loads', () => {
    const violations = MAIN_SERVER.flatMap((entry) => {
      return violationsFrom(entry)
    })

    expect(violations).toEqual([])
  })
})
