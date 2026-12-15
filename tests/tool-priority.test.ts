import { describe, expect, it, vi } from 'vitest'

import {
  lowerBackgroundThreads,
  withToolBackgroundPriority,
} from '../src/server/system/tool-priority'

describe('lowerBackgroundThreads', () => {
  it('lowers every linux task thread except the main thread', () => {
    const calls: [number, number][] = []

    const count = lowerBackgroundThreads({
      platform: 'linux',
      mainPid: 100,
      readTaskIds: () => {
        return ['100', '101', '102']
      },
      setPriority: (pid, priority) => {
        calls.push([pid, priority])
      },
    })

    expect(count).toBe(2)

    expect(
      calls.map(([pid]) => {
        return pid
      }),
    ).toEqual([101, 102])
  })

  it('does nothing on platforms without per-thread nice', () => {
    const setPriority = vi.fn()

    expect(
      lowerBackgroundThreads({
        platform: 'darwin',
        mainPid: 100,
        readTaskIds: () => {
          return ['101']
        },
        setPriority,
      }),
    ).toBe(0)

    expect(setPriority).not.toHaveBeenCalled()
  })
})

describe('withToolBackgroundPriority', () => {
  it('lowers and restores the process priority on macOS', async () => {
    const calls: [number, number][] = []
    let current = 0

    const value = await withToolBackgroundPriority(
      async () => {
        return 'done'
      },
      {
        platform: 'darwin',
        mode: 'below',
        mainPid: 100,
        watchMs: 0,
        getPriority: () => {
          return current
        },
        setPriority: (pid, priority) => {
          calls.push([pid, priority])
          current = priority
        },
      },
    )

    expect(value).toBe('done')

    expect(
      calls.map(([pid]) => {
        return pid
      }),
    ).toEqual([100, 100])

    expect(calls[1]?.[1]).toBe(0)
  })

  it('lowers background threads on linux and restores nothing on the main thread', async () => {
    const calls: [number, number][] = []

    await withToolBackgroundPriority(
      async () => {
        return null
      },
      {
        platform: 'linux',
        mode: 'below',
        mainPid: 100,
        watchMs: 0,
        readTaskIds: () => {
          return ['100', '101']
        },
        setPriority: (pid, priority) => {
          calls.push([pid, priority])
        },
      },
    )

    expect(calls.length).toBeGreaterThanOrEqual(2)

    expect(
      calls.every(([pid]) => {
        return pid === 101
      }),
    ).toBe(true)
  })

  it('skips priority changes in normal mode', async () => {
    const setPriority = vi.fn()

    await withToolBackgroundPriority(
      async () => {
        return null
      },
      {
        platform: 'win32',
        mode: 'normal',
        mainPid: 100,
        watchMs: 0,
        setPriority,
      },
    )

    expect(setPriority).not.toHaveBeenCalled()
  })
})
