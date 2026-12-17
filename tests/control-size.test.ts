import { describe, expect, it } from 'vitest'

import { controlSizeForLegacyHeight } from '@/ui/control-size'

describe('controlSizeForLegacyHeight', () => {
  it('maps the 0.5.2 prompt chip height to sm', () => {
    expect(controlSizeForLegacyHeight(24)).toBe('sm')
  })

  it('maps the 0.5.2 clear and bar control height to md', () => {
    expect(controlSizeForLegacyHeight(32)).toBe('md')
  })

  it('keeps the round 7 height on lg', () => {
    expect(controlSizeForLegacyHeight(44)).toBe('lg')
  })
})
