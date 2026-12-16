import { describe, expect, it, vi } from 'vitest'

import { withToolBackgroundPriority } from '../src/server/system/tool-priority'

describe('withToolBackgroundPriority', () => {
  it.each(['darwin', 'win32', 'linux'] as const)(
    'never changes priority for overlapping tasks on %s',
    async (platform) => {
      const getPriority = vi.fn(() => {
        return 0
      })

      const setPriority = vi.fn()
      const firstGate = Promise.withResolvers<void>()
      const secondGate = Promise.withResolvers<void>()

      const options = {
        platform,
        mode: 'below' as const,
        mainPid: 100,
        getPriority,
        setPriority,
      }

      const first = withToolBackgroundPriority(async () => {
        await firstGate.promise

        return 'first'
      }, options)

      const second = withToolBackgroundPriority(async () => {
        await secondGate.promise

        return 'second'
      }, options)

      firstGate.resolve()
      secondGate.resolve()

      await expect(Promise.all([first, second])).resolves.toEqual(['first', 'second'])
      expect(getPriority).not.toHaveBeenCalled()
      expect(setPriority).not.toHaveBeenCalled()
    },
  )

  it('returns the task value in normal mode', async () => {
    const getPriority = vi.fn()
    const setPriority = vi.fn()

    const value = await withToolBackgroundPriority(
      async () => {
        return 'done'
      },
      {
        platform: 'win32',
        mode: 'normal',
        mainPid: 100,
        getPriority,
        setPriority,
      },
    )

    expect(value).toBe('done')
    expect(getPriority).not.toHaveBeenCalled()
    expect(setPriority).not.toHaveBeenCalled()
  })
})
