import { beforeAll, describe, expect, it } from 'vitest'

import type * as ToolsRepo from '@/server/repos/tools'
import type { SetProgressParams } from '@/server/tools/common'

import {
  createProgressThrottle,
  PROGRESS_MIN_INTERVAL_MS,
} from '../src/server/tools/progress-throttle'
import { makeTool, openToolsRepo, resetTools } from './helpers/tools-fixture'

let repo: typeof ToolsRepo
let setProgress: (params: SetProgressParams) => Promise<void>

beforeAll(async () => {
  repo = await openToolsRepo()

  ;({ setProgress } = await import('@/server/tools/common'))
})

describe('setProgress', () => {
  it('persists the percent and the ETA on a running record', async () => {
    await resetTools()

    const record = makeTool({ status: 'running' })

    await repo.saveTool(record)
    await setProgress({ id: record.id, progress: 40, etaSeconds: 12 })

    const saved = await repo.getTool(record.id)

    expect(saved?.progress).toBe(40)
    expect(saved?.etaSeconds).toBe(12)
  })

  it('leaves a finished record without progress', async () => {
    await resetTools()

    const record = makeTool({ status: 'completed' })

    await repo.saveTool(record)
    await setProgress({ id: record.id, progress: 50, etaSeconds: 5 })

    const saved = await repo.getTool(record.id)

    expect(saved?.progress).toBeUndefined()
    expect(saved?.etaSeconds).toBeUndefined()
  })
})

describe('createProgressThrottle', () => {
  it('writes once per interval for a record', () => {
    const throttle = createProgressThrottle()
    const interval = PROGRESS_MIN_INTERVAL_MS

    expect(throttle.shouldWrite('run-a', 0)).toBe(true)
    expect(throttle.shouldWrite('run-a', interval - 1)).toBe(false)
    expect(throttle.shouldWrite('run-a', interval)).toBe(true)
    expect(throttle.shouldWrite('run-a', interval * 2 - 1)).toBe(false)
    expect(throttle.shouldWrite('run-a', interval * 2)).toBe(true)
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
