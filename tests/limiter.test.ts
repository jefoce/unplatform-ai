import { describe, expect, it } from 'vitest'

import { createLimiter } from '@/server/sync/limiter'

describe('createLimiter concurrency', () => {
  it('never runs more than max tasks when a slot frees up', async () => {
    const limiter = createLimiter('test-limiter-peak', 1)
    let running = 0
    let peak = 0

    const task = (gate: Promise<void>) => {
      return async () => {
        running += 1
        peak = Math.max(peak, running)
        await gate
        running -= 1
      }
    }

    const first = Promise.withResolvers<void>()
    const a = limiter.run(task(first.promise))
    const b = limiter.run(task(Promise.resolve()))

    first.resolve()

    const c = Promise.resolve()
      .then(() => {})
      .then(() => {
        return limiter.run(task(Promise.resolve()))
      })

    await Promise.all([a, b, c])

    expect(peak).toBe(1)
  })

  it('runs at most two thumbnail tasks at once', async () => {
    const limiter = createLimiter('thumbQueue', 2)
    const gate = Promise.withResolvers<void>()
    let running = 0
    let peak = 0

    const task = async () => {
      running += 1
      peak = Math.max(peak, running)
      await gate.promise
      running -= 1
    }

    const tasks = Array.from({ length: 5 }, () => {
      return limiter.run(task)
    })

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(peak).toBe(2)

    gate.resolve()

    await Promise.all(tasks)
    expect(peak).toBe(2)
  })
})

describe('createLimiter queue order', () => {
  it('starts queued tasks in FIFO order', async () => {
    const limiter = createLimiter('test-limiter-fifo', 1)
    const first = Promise.withResolvers<void>()
    const started: string[] = []

    const task = (name: string, gate: Promise<void>) => {
      return async () => {
        started.push(name)
        await gate
      }
    }

    const a = limiter.run(task('a', first.promise))
    const b = limiter.run(task('b', Promise.resolve()))
    const c = limiter.run(task('c', Promise.resolve()))

    first.resolve()

    await Promise.all([a, b, c])

    expect(started).toEqual(['a', 'b', 'c'])
  })

  it('frees the slot when a task rejects', async () => {
    const limiter = createLimiter('test-limiter-reject', 1)
    const first = Promise.withResolvers<void>()
    let hasSecondStarted = false

    const failing = limiter.run(async () => {
      await first.promise

      throw new Error('boom')
    })

    const second = limiter.run(async () => {
      hasSecondStarted = true

      return 'ok'
    })

    first.resolve()

    await expect(failing).rejects.toThrow('boom')
    await expect(second).resolves.toBe('ok')
    expect(hasSecondStarted).toBe(true)
  })
})

describe('createLimiter with a changing limit', () => {
  it('drains to a lowered limit before new work starts', async () => {
    let max = 2
    let running = 0
    const started: string[] = []

    const limiter = createLimiter('test-limiter-lowered', () => {
      return max
    })

    const task = (name: string, gate: Promise<void>) => {
      return async () => {
        running += 1
        started.push(`${name}:${running}`)
        await gate
        running -= 1
      }
    }

    const first = Promise.withResolvers<void>()
    const second = Promise.withResolvers<void>()
    const a = limiter.run(task('a', first.promise))
    const b = limiter.run(task('b', second.promise))
    const c = limiter.run(task('c', Promise.resolve()))

    max = 1
    first.resolve()
    await a

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(started).toEqual(['a:1', 'b:2'])

    second.resolve()
    await Promise.all([b, c])

    expect(started).toEqual(['a:1', 'b:2', 'c:1'])
  })

  it('admits waiting work after the limit goes up', async () => {
    let max = 1
    const gate = Promise.withResolvers<void>()
    let started = 0

    const limiter = createLimiter('test-limiter-raised', () => {
      return max
    })

    const task = async () => {
      started += 1
      await gate.promise
    }

    const runs = [limiter.run(task), limiter.run(task)]

    max = 3
    runs.push(limiter.run(task))

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(started).toBe(3)
    gate.resolve()
    await Promise.all(runs)
  })
})

describe('createLimiter abort', () => {
  it('drops an aborted waiter at once and keeps the queue moving', async () => {
    const limiter = createLimiter('test-limiter-abort', 1)
    const gate = Promise.withResolvers<void>()
    const controller = new AbortController()
    let didRunAborted = false

    const first = limiter.run(() => {
      return gate.promise
    })

    const aborted = limiter.run(async () => {
      didRunAborted = true
    }, controller.signal)

    const last = limiter.run(async () => {
      return 'ok'
    })

    controller.abort()
    await expect(aborted).rejects.toThrow('Cancelled before it started')

    gate.resolve()
    await first
    await expect(last).resolves.toBe('ok')
    expect(didRunAborted).toBe(false)
  })

  it('never starts a task whose signal was already aborted', async () => {
    const limiter = createLimiter('test-limiter-aborted-early', 1)
    let didRun = false

    const run = limiter.run(async () => {
      didRun = true
    }, AbortSignal.abort())

    await expect(run).rejects.toThrow('Cancelled before it started')
    expect(didRun).toBe(false)
  })
})
