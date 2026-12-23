import { randomUUID } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'

interface RaceState {
  store: Map<string, ToolRecord>
  delayId: string | null
  gate: Promise<void> | null
  entered: (() => void) | null
}

const control = vi.hoisted<RaceState>(() => {
  return {
    store: new Map<string, ToolRecord>(),
    delayId: null,
    gate: null,
    entered: null,
  }
})

vi.mock('@/server/repos/tools', () => {
  return {
    loadTool: async (id: string): Promise<ToolRecord | null> => {
      return control.store.get(id) ?? null
    },
    updateTool: async (
      id: string,
      patch: (record: ToolRecord) => ToolRecord | null,
    ): Promise<ToolRecord | null> => {
      if (id === control.delayId) {
        control.entered?.()

        await control.gate
      }

      const current = control.store.get(id)

      if (!current) {
        return null
      }

      const next = patch(current)

      if (!next) {
        return null
      }

      control.store.set(id, next)

      return next
    },
  }
})

const { claimWaitingOrder, enqueueWaiting, setActiveLabel, syncWaiting } =
  await import('@/server/tools/tool-waiting')

function toolRecord(id: string): ToolRecord {
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-1' },
    inputs: { scale: 2 },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

describe('enqueueWaiting', () => {
  beforeEach(() => {
    control.store.clear()
    control.delayId = null
    control.gate = null
    control.entered = null
    setActiveLabel(null)
  })

  it('keeps a record another sync sees before its status write lands', async () => {
    const firstId = randomUUID()
    const secondId = randomUUID()

    control.store.set(firstId, toolRecord(firstId))
    control.store.set(secondId, toolRecord(secondId))

    claimWaitingOrder(firstId)
    claimWaitingOrder(secondId)
    setActiveLabel('Upscale')

    const gate = Promise.withResolvers<void>()

    control.gate = gate.promise
    control.delayId = firstId

    const entered = new Promise<void>((resolve) => {
      control.entered = resolve
    })

    const enqueue = enqueueWaiting(firstId)

    await entered

    // A sync from another run reads firstId while its queued-to-waiting write is held.
    const sync = syncWaiting()

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    gate.resolve()
    await Promise.all([enqueue, sync])

    control.delayId = null
    control.gate = null

    await enqueueWaiting(secondId)

    expect(control.store.get(firstId)?.queuePosition).toBe(1)
    expect(control.store.get(secondId)?.queuePosition).toBe(2)
  })
})
