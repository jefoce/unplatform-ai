import { describe, expect, it } from 'vitest'

import { shouldProbeGlass } from '../src/lib/glass-fallback'

describe('shouldProbeGlass', () => {
  it('probes Full at idle', () => {
    expect(shouldProbeGlass({ isFull: true, isFallback: false, hasActiveToolRun: false })).toBe(
      true,
    )
  })

  it('never probes while a tool run is active', () => {
    expect(shouldProbeGlass({ isFull: true, isFallback: false, hasActiveToolRun: true })).toBe(
      false,
    )
  })

  it('never re-probes after a fallback', () => {
    expect(shouldProbeGlass({ isFull: true, isFallback: true, hasActiveToolRun: false })).toBe(
      false,
    )
  })

  it('does not probe a lower level', () => {
    expect(shouldProbeGlass({ isFull: false, isFallback: false, hasActiveToolRun: false })).toBe(
      false,
    )
  })
})
