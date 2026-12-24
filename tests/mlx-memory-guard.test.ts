import { afterAll, afterEach, describe, expect, it } from 'vitest'

import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes } from '@/core/mlx/memory'
import { budgetOf, memoryIssueOf } from '@/core/mlx/memory-view'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import {
  acceptedMemoryOf,
  acceptMemory,
  assertMemory,
  fitToMemory,
  memoryForRun,
  memoryViewOf,
  type MlxRun,
  runShapeOf,
} from '@/server/mlx/memory-guard'
import { setMlxMemoryLimit } from '@/server/mlx/service'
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

/** What the worker does before a run: fit it, then hold it unless the user accepted this much. */
async function start(run: MlxRun, loadedBytes = 0): Promise<void> {
  const room = await memoryForRun(loadedBytes)
  const fitted = fitToMemory(run, budgetOf(room))

  if (acceptedMemoryOf(fitted) === null) {
    assertMemory(memoryViewOf(fitted, room))
  }
}

function neededBy(run: MlxRun): number {
  return estimateMlxMemoryBytes(runShapeOf(run))
}

/** Never streams, because its precision is reduced on loading. */
const FIXED: MlxRun = { ...RUN, model: { ...MODEL, loadBits: 8 } }

afterEach(async () => {
  await setMlxMemoryLimit(null)
})

describe('mlx memory guard', () => {
  it('holds a run that would swap and says how much is missing', async () => {
    setFree(GB)

    await expect(start(FIXED)).rejects.toThrow('needs about 4 GB and 1 GB is free')
    await expect(start(FIXED)).rejects.toThrow('swap')
  })

  it('counts a loaded model as memory the run can reuse', async () => {
    setFree(3 * GB)

    await expect(start(FIXED)).rejects.toThrow('Not enough memory')
    await expect(start(FIXED, 2 * GB)).resolves.toBeUndefined()
  })

  it('talks about the limit, not swap, when only the limit is in the way', async () => {
    setFree(60 * GB)
    await setMlxMemoryLimit(4)

    const large = { ...FIXED, width: 2048, height: 2048 }

    await expect(start(large)).rejects.toThrow('your limit of 4 GB')
    await expect(start(large)).rejects.not.toThrow('swap')

    const view = memoryViewOf(large, await memoryForRun(0))

    expect(memoryIssueOf(view)).toBe('limit')
    expect(memoryIssueOf({ ...view, freeBytes: GB })).toBe('swap')
    expect(memoryIssueOf({ ...view, limitBytes: 60 * GB })).toBeNull()
  })

  it('remembers an accepted warning for that size only', () => {
    const shown = { bytes: neededBy(RUN), hasSwap: true }

    acceptMemory(RUN, shown)

    expect(acceptedMemoryOf(RUN)).toEqual(shown)
    expect(acceptedMemoryOf({ ...RUN, width: 2048 })).toBeNull()
  })

  it('holds for the amount the window showed, whatever is free when the answer comes', async () => {
    const streamed = { ...RUN, isStreamed: true }

    const large = {
      ...RUN,
      model: { ...MODEL, files: [{ path: 'a', bytes: 12 * GB, sha256: null }] },
    }

    setFree(2 * GB)
    // The window said what the streamed run takes. Then a lot of memory became free.
    acceptMemory(large, { bytes: neededBy(streamed), hasSwap: true })
    setFree(30 * GB)

    expect(acceptedMemoryOf({ ...large, isStreamed: true })).not.toBeNull()
    expect(acceptedMemoryOf({ ...large, isStreamed: false })).toBeNull()
    expect(acceptedMemoryOf({ ...large, isStreamed: true, hasReferences: true })).toBeNull()
  })

  it('asks again after a new limit', async () => {
    acceptMemory(RUN, { bytes: 100 * GB, hasSwap: true })
    await setMlxMemoryLimit(6)

    expect(acceptedMemoryOf(RUN)).toBeNull()
  })

  it('asks again when the same size needs more memory than accepted', () => {
    const lora = { ...MODEL, id: 'lora', files: [{ path: 'l', bytes: 3 * GB, sha256: null }] }
    const heavier = { ...RUN, choice: { ...RUN.choice, loras: [{ model: lora, scale: 1 }] } }

    acceptMemory(RUN, { bytes: neededBy(RUN), hasSwap: true })

    for (const isStreamed of [false, true]) {
      expect(neededBy({ ...heavier, isStreamed })).toBeGreaterThan(neededBy({ ...RUN, isStreamed }))
    }

    expect(acceptedMemoryOf({ ...heavier, isStreamed: false })).toBeNull()
  })
})
