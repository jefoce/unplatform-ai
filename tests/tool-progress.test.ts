import { describe, expect, it } from 'vitest'

import {
  createProgressThrottle,
  PROGRESS_MIN_INTERVAL_MS,
} from '../src/server/tools/progress-throttle'

describe('createProgressThrottle', () => {
  it('keeps at most ten progress writes a second per record', () => {
    const throttle = createProgressThrottle()

    expect(PROGRESS_MIN_INTERVAL_MS).toBe(100)
    expect(throttle.shouldWrite('run-a', 0)).toBe(true)
    expect(throttle.shouldWrite('run-a', 99)).toBe(false)
    expect(throttle.shouldWrite('run-a', 100)).toBe(true)
    expect(throttle.shouldWrite('run-a', 199)).toBe(false)
    expect(throttle.shouldWrite('run-a', 200)).toBe(true)
  })

  it('throttles each record on its own', () => {
    const throttle = createProgressThrottle()

    expect(throttle.shouldWrite('run-a', 0)).toBe(true)
    expect(throttle.shouldWrite('run-b', 0)).toBe(true)
    expect(throttle.shouldWrite('run-a', 50)).toBe(false)
    expect(throttle.shouldWrite('run-b', 50)).toBe(false)
  })

  it('writes again right after a record is forgotten', () => {
    const throttle = createProgressThrottle()

    expect(throttle.shouldWrite('run-a', 0)).toBe(true)
    expect(throttle.shouldWrite('run-a', 50)).toBe(false)

    throttle.forget('run-a')

    expect(throttle.shouldWrite('run-a', 50)).toBe(true)
  })

  it('prunes finished runs so the map stays bounded', () => {
    const throttle = createProgressThrottle(100, 1000)

    for (let index = 0; index < 100; index += 1) {
      throttle.shouldWrite(`run-${String(index)}`, 0)
    }

    expect(throttle.size()).toBe(100)

    throttle.shouldWrite('run-live', 5000)

    expect(throttle.size()).toBe(1)
  })
})
