import { describe, expect, it } from 'vitest'

import {
  appliedGlassLevel,
  expectedSurfaceAlpha,
  glassLevelsForOs,
  LINUX_SAFE_GLASS,
} from './e2e/lib/glass-platform.mjs'

describe('appliedGlassLevel', () => {
  it('clamps Full to the safe level on Linux', () => {
    expect(appliedGlassLevel('full', true)).toBe(LINUX_SAFE_GLASS)
    expect(LINUX_SAFE_GLASS).toBe('light')
  })

  it('keeps Off and Light on Linux', () => {
    expect(appliedGlassLevel('off', true)).toBe('off')
    expect(appliedGlassLevel('light', true)).toBe('light')
  })

  it('keeps every level off Linux', () => {
    expect(appliedGlassLevel('full', false)).toBe('full')
    expect(appliedGlassLevel('light', false)).toBe('light')
    expect(appliedGlassLevel('off', false)).toBe('off')
  })
})

describe('glassLevelsForOs', () => {
  it('drops Full on Linux, which never paints it', () => {
    expect(glassLevelsForOs(true)).toEqual(['light', 'off'])
  })

  it('offers all three levels off Linux', () => {
    expect(glassLevelsForOs(false)).toEqual(['full', 'light', 'off'])
  })
})

describe('expectedSurfaceAlpha', () => {
  it('reads an opaque solid on Linux for every level', () => {
    expect(expectedSurfaceAlpha('light', true)).toBe(1)
    expect(expectedSurfaceAlpha('off', true)).toBe(1)
  })

  it('keeps the translucent tint off Linux', () => {
    expect(expectedSurfaceAlpha('light', false)).toBe(0.88)
  })
})
