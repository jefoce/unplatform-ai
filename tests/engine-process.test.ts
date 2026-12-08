import os from 'node:os'

import { describe, expect, it, vi } from 'vitest'

import { lowerEnginePriority } from '../src/server/tools/onnx/process-priority'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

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
