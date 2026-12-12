import { describe, expect, it } from 'vitest'

import { realFacesCasesFor } from './e2e/cases/real-faces.mjs'

describe('real faces e2e case', () => {
  it('is disabled unless the flag is set', () => {
    expect(realFacesCasesFor(false)).toEqual([])
  })

  it('runs the real restore engine when enabled', () => {
    const cases = realFacesCasesFor(true)
    const [entry] = cases

    if (entry === undefined) {
      throw new Error('Expected one real faces case')
    }

    expect(cases).toHaveLength(1)
    expect(entry.name).toBe('real-faces')
    expect(entry.serverEnv.RESTORE_MOCK).toBeNull()
  })
})
