import { describe, expect, it } from 'vitest'

import { toPosixRelative } from './paths'

describe('toPosixRelative', () => {
  it('turns Windows separators into forward slashes', () => {
    expect(toPosixRelative('core\\constants.ts')).toBe('core/constants.ts')
  })

  it('leaves forward slashes alone', () => {
    expect(toPosixRelative('features/tools/mask/mask-magic-outline.tsx')).toBe(
      'features/tools/mask/mask-magic-outline.tsx',
    )
  })

  it('normalizes a parent relative path', () => {
    expect(toPosixRelative('..\\server\\tools\\onnx\\tiling.mjs')).toBe(
      '../server/tools/onnx/tiling.mjs',
    )
  })
})
