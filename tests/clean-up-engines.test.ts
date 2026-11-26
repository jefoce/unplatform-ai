import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { ModelMissingError } from '@/core/tools/tool-errors'
import type * as EnginesModule from '@/server/tools/clean-up/engines'

const ROOT = path.join(os.tmpdir(), `cf-clean-up-engines-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.CLEAN_UP_MOCK

process.env.STORAGE_ROOT = ROOT
delete process.env.CLEAN_UP_MOCK

let engines: typeof EnginesModule

beforeAll(async () => {
  engines = await import('@/server/tools/clean-up/engines')
})

afterAll(() => {
  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT
  } else {
    process.env.STORAGE_ROOT = PREVIOUS_ROOT
  }

  if (PREVIOUS_MOCK === undefined) {
    delete process.env.CLEAN_UP_MOCK
  } else {
    process.env.CLEAN_UP_MOCK = PREVIOUS_MOCK
  }
})

describe('clean up engines', () => {
  it('hides the tool while no engine is present', async () => {
    const availability = await engines.cleanUpAvailability()

    expect(availability.enabled).toBe(false)
    expect(availability.reason).toStrictEqual(expect.any(String))
  })

  it('reports a built-in whose model is not installed', async () => {
    await expect(engines.resolveCleanUpBuiltin('fast')).rejects.toBeInstanceOf(ModelMissingError)
  })

  it('lists custom engines after the empty built-in list', async () => {
    const enginesList = await engines.listCleanUpEngines()

    expect(enginesList).toEqual([])
  })

  it('treats mock mode as available', async () => {
    process.env.CLEAN_UP_MOCK = '1'

    const availability = await engines.cleanUpAvailability()

    expect(availability).toStrictEqual({ enabled: true, reason: null })

    delete process.env.CLEAN_UP_MOCK
  })
})
