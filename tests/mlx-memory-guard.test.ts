import { afterAll, describe, expect, it } from 'vitest'

import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { allowSwap, assertNoSwap, isSwapAllowed, type MlxRun } from '@/server/mlx/memory-guard'
import { availableMemoryBytes } from '@/server/system/available-memory'
import { setFreeMemoryProbe } from '@/server/tools/onnx/memory-probe'

const GB = 1_000_000_000

const MODEL: MlxInstalledModel = {
  id: 'owner-model',
  repoId: 'owner/model',
  revision: 'a'.repeat(40),
  layoutId: 'flux2-klein',
  runtime: 'mflux',
  base: 'black-forest-labs/FLUX.2-klein-4B',
  kind: 'image',
  name: 'My model',
  icon: 'bfl',
  files: [{ path: 'a.safetensors', bytes: 2 * GB, sha256: null }],
  licenseName: null,
  acceptedLicenseAt: null,
  addedAt: '2026-12-22T00:00:00.000Z',
  presets: [],
  resolutions: [],
  settings: NO_SETTINGS,
  loadBits: null,
  lora: null,
  isUnverified: false,
  installedAt: '2026-12-22T00:00:00.000Z',
}

const RUN: MlxRun = {
  model: MODEL,
  width: 1024,
  height: 1024,
  seconds: null,
  choice: { preset: null, loras: [], addOns: [] },
  hasReferences: false,
}

function setFree(bytes: number): void {
  setFreeMemoryProbe(() => {
    return bytes
  })
}

afterAll(() => {
  setFreeMemoryProbe(availableMemoryBytes)
})

describe('mlx memory guard', () => {
  it('holds a run that would swap and says how much is missing', async () => {
    setFree(GB)

    await expect(assertNoSwap(RUN, 0)).rejects.toThrow('needs about 5 GB and 1 GB is free')
  })

  it('counts a loaded model as memory the run can reuse', async () => {
    setFree(3 * GB)

    await expect(assertNoSwap(RUN, 0)).rejects.toThrow('Not enough memory')
    await expect(assertNoSwap(RUN, 2 * GB)).resolves.toBeUndefined()
  })

  it('remembers an accepted warning for that size only', () => {
    allowSwap(RUN)

    expect(isSwapAllowed(RUN)).toBe(true)
    expect(isSwapAllowed({ ...RUN, width: 2048 })).toBe(false)
  })

  it('asks again when the same size needs more memory than accepted', () => {
    const lora = { ...MODEL, id: 'lora', files: [{ path: 'l', bytes: 3 * GB, sha256: null }] }
    const heavier = { ...RUN, choice: { ...RUN.choice, loras: [{ model: lora, scale: 1 }] } }

    allowSwap(RUN)
    expect(isSwapAllowed(heavier)).toBe(false)

    allowSwap(heavier)
    expect([isSwapAllowed(heavier), isSwapAllowed(RUN)]).toEqual([true, true])
  })
})
