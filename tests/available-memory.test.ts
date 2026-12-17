import { describe, expect, it } from 'vitest'

import { parseVmStatBytes } from '@/server/system/available-memory'

const VM_STAT = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                              1000.
Pages active:                            2000.
Pages inactive:                          3000.
Pages speculative:                        400.
Pages throttled:                            0.
Pages wired down:                         500.
Pages purgeable:                          600.
`

describe('vm_stat parsing', () => {
  it('counts free, inactive, speculative and purgeable pages', () => {
    const bytes = parseVmStatBytes(VM_STAT)

    expect(bytes).toBe((1000 + 3000 + 400 + 600) * 16384)
  })

  it('returns null when the page size header is missing', () => {
    expect(parseVmStatBytes('Pages free: 1000.\n')).toBeNull()
  })
})
