import { describe, expect, it } from 'vitest'

import { defaultIntraOpThreads } from '../src/server/tools/onnx/execution-providers.mjs'

describe('defaultIntraOpThreads', () => {
  it('uses half the logical CPUs on a wide machine', () => {
    expect(defaultIntraOpThreads(16)).toBe(8)
    expect(defaultIntraOpThreads(32)).toBe(16)
  })

  it('leaves at least two cores for the host and the web view', () => {
    expect(defaultIntraOpThreads(8)).toBe(4)
    expect(defaultIntraOpThreads(4)).toBe(2)
  })

  it('never drops below one thread on a small machine', () => {
    expect(defaultIntraOpThreads(3)).toBe(1)
    expect(defaultIntraOpThreads(2)).toBe(1)
    expect(defaultIntraOpThreads(1)).toBe(1)
  })

  it('never returns more than cores minus two', () => {
    for (let cores = 1; cores <= 64; cores += 1) {
      expect(defaultIntraOpThreads(cores)).toBeGreaterThanOrEqual(1)
      expect(defaultIntraOpThreads(cores)).toBeLessThanOrEqual(Math.max(1, cores - 2))
    }
  })
})
