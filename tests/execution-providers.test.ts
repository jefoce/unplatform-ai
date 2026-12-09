import { describe, expect, it } from 'vitest'

import {
  defaultIntraOpThreads,
  threadModeFromEnv,
} from '../src/server/tools/onnx/execution-providers.mjs'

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

describe('threadModeFromEnv', () => {
  it('reads a mode only when E2E is set', () => {
    expect(threadModeFromEnv({ E2E_ENGINE_THREADS: 'half' })).toBeNull()
    expect(threadModeFromEnv({ E2E: '1', E2E_ENGINE_THREADS: 'half' })).toBe('half')
    expect(threadModeFromEnv({ E2E: '1', E2E_ENGINE_THREADS: 'cap' })).toBe('cap')
  })

  it('ignores an unknown mode', () => {
    expect(threadModeFromEnv({ E2E: '1', E2E_ENGINE_THREADS: 'all' })).toBeNull()
    expect(threadModeFromEnv({ E2E: '1' })).toBeNull()
  })
})

describe('defaultIntraOpThreads with an explicit mode', () => {
  it('forces the uncapped half when the mode is half', () => {
    expect(defaultIntraOpThreads(16, 'half')).toBe(8)
    expect(defaultIntraOpThreads(9, 'half')).toBe(4)
    expect(defaultIntraOpThreads(1, 'half')).toBe(1)
  })

  it('applies the absolute cap when the mode is cap', () => {
    expect(defaultIntraOpThreads(16, 'cap')).toBe(4)
    expect(defaultIntraOpThreads(10, 'cap')).toBe(4)
    expect(defaultIntraOpThreads(6, 'cap')).toBe(3)
    expect(defaultIntraOpThreads(4, 'cap')).toBe(2)
    expect(defaultIntraOpThreads(2, 'cap')).toBe(1)
  })

  it('makes the half and cap modes differ on a wide machine', () => {
    expect(defaultIntraOpThreads(16, 'half')).not.toBe(defaultIntraOpThreads(16, 'cap'))
  })
})
