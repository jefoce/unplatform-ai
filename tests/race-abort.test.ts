import { describe, expect, it } from 'vitest'

import { raceAbort } from '@/server/sync/race-abort'

describe('race abort', () => {
  it('returns the task result when the signal stays live', async () => {
    const controller = new AbortController()
    const result = await raceAbort(Promise.resolve('done'), controller.signal)

    expect(result).toBe('done')
  })

  it('rejects as soon as the signal aborts and leaves the task running', async () => {
    const controller = new AbortController()
    const task = Promise.withResolvers<string>()
    const raced = raceAbort(task.promise, controller.signal)

    controller.abort(new Error('cancelled'))

    await expect(raced).rejects.toThrow('cancelled')
    task.resolve('late')
  })

  it('rejects at once when the signal is already aborted', async () => {
    const controller = new AbortController()

    controller.abort(new Error('cancelled'))

    await expect(raceAbort(Promise.resolve('done'), controller.signal)).rejects.toThrow('cancelled')
  })

  it('passes a task failure through', async () => {
    const controller = new AbortController()

    await expect(raceAbort(Promise.reject(new Error('failed')), controller.signal)).rejects.toThrow(
      'failed',
    )
  })
})
