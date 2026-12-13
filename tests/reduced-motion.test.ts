import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { toPosixRelative } from './helpers/paths'

const SRC_DIR = path.join(process.cwd(), 'src')
const SOURCE_EXTENSIONS = new Set(['.css', '.js', '.jsx', '.mjs', '.ts', '.tsx'])
const REDUCED_MOTION = /prefers-reduced-motion(?!: no-preference)|motion-reduce:|motion-safe:/

const ALLOWED = new Set([
  'features/tools/mask/mask-magic-outline.tsx',
  // The Blur depth scan is a canvas sweep, so it reads the media query in JS.
  'features/generator/generate/blur-depth-field.ts',
  // The Blur photo dim crossfade must not animate for a reduced-motion reader.
  'features/generator/generate/BlurPreviewLayer.tsx',
])

/** Source files under `src`, recursively. */
function sourceFiles(): string[] {
  return fs
    .readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
    .filter((file) => {
      return SOURCE_EXTENSIONS.has(path.extname(file))
    })
    .map(toPosixRelative)
}

describe('reduced motion', () => {
  it('has no reduced-motion opt-out in src', () => {
    const offenders = sourceFiles().filter((file) => {
      if (ALLOWED.has(file)) {
        return false
      }

      return REDUCED_MOTION.test(fs.readFileSync(path.join(SRC_DIR, file), 'utf8'))
    })

    expect(offenders).toEqual([])
  })
})
