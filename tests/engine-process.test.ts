import os from 'node:os'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { lowerEnginePriority, priorityModeFromEnv } from '../src/server/tools/onnx/process-priority'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('lowerEnginePriority', () => {
  it('drops the engine child below normal priority', () => {
    const setPriority = vi.fn()

    expect(lowerEnginePriority(4321, setPriority)).toBe(true)
    expect(setPriority).toHaveBeenCalledWith(4321, BELOW_NORMAL)
  })

  it('skips a missing or invalid pid', () => {
    const setPriority = vi.fn()

    expect(lowerEnginePriority(undefined, setPriority)).toBe(false)
    expect(lowerEnginePriority(0, setPriority)).toBe(false)
    expect(lowerEnginePriority(-4, setPriority)).toBe(false)
    expect(lowerEnginePriority(1.5, setPriority)).toBe(false)
    expect(setPriority).not.toHaveBeenCalled()
  })

  it('falls back to normal priority when the OS refuses the change', () => {
    const setPriority = vi.fn(() => {
      throw new Error('not permitted')
    })

    expect(lowerEnginePriority(4321, setPriority)).toBe(false)
  })
})

describe('priorityModeFromEnv', () => {
  it('defaults to below normal', () => {
    expect(priorityModeFromEnv({})).toBe('below')
    expect(priorityModeFromEnv({ E2E_ENGINE_PRIORITY: 'normal' })).toBe('below')
  })

  it('lets E2E force normal priority', () => {
    expect(priorityModeFromEnv({ E2E: '1', E2E_ENGINE_PRIORITY: 'normal' })).toBe('normal')
    expect(priorityModeFromEnv({ E2E: '1', E2E_ENGINE_PRIORITY: 'below' })).toBe('below')
  })
})

describe('lowerEnginePriority in normal mode', () => {
  it('skips the OS call when E2E forces normal priority', () => {
    vi.stubEnv('E2E', '1')
    vi.stubEnv('E2E_ENGINE_PRIORITY', 'normal')
    const setPriority = vi.fn()

    expect(lowerEnginePriority(4321, setPriority)).toBe(false)
    expect(setPriority).not.toHaveBeenCalled()
  })
})
