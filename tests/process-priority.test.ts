import { afterEach, describe, expect, it, vi } from 'vitest'

import { lowerEnginePriority } from '../src/server/tools/onnx/process-priority'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('lowerEnginePriority failure', () => {
  it('returns false and logs once when the OS refuses the change', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const setPriority = vi.fn(() => {
      throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' })
    })

    const didLower = lowerEnginePriority(4321, setPriority)

    expect(didLower).toBe(false)
    expect(setPriority).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
