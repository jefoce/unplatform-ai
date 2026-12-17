import { describe, expect, it } from 'vitest'

import { parseVmStat, peakOverBaseline } from '../scripts/lib/vmstat.mjs'

const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                              1000.
Pages active:                            2000.
Pages wired down:                         500.
Pages occupied by compressor:             300.
`

describe('parseVmStat', () => {
  it('counts active, wired and compressor pages', () => {
    expect(parseVmStat(VM_STAT)).toBe((2000 + 500 + 300) * 16384)
  })

  it('returns null without the page size', () => {
    expect(parseVmStat('Pages active: 10.\n')).toBeNull()
  })
})

describe('peakOverBaseline', () => {
  it('returns the highest sample over the baseline', () => {
    expect(peakOverBaseline([100, 300, 200], 100)).toBe(200)
  })

  it('returns zero without samples', () => {
    expect(peakOverBaseline([], 100)).toBe(0)
  })
})
