import { describe, expect, it } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { type ToolInputs, ToolInputsSchema } from '@/core/tools/tool-inputs'
import type { ToolStatus } from '@/core/tools/tool-types'
import { activeRunRecordOf } from '@/features/tools/tool-run-guard'
import type { ToolRunEntry, ToolRunMeta } from '@/features/tools/tool-run-types'

const SOURCE = { recordKind: 'image' as const, recordId: 'record-one', outputId: 'output-one' }

function body(inputs: ToolInputs): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: SOURCE,
    fromVersionId: 'version-one',
    inputs: ToolInputsSchema.parse(inputs),
  }
}

function metaFor(request: ToolCreateBody): ToolRunMeta {
  return {
    recordId: 'record-one',
    itemId: 'output-one',
    kind: 'upscale',
    label: 'Upscale',
    body: request,
  }
}

function recordOf(id: string): ToolRecord {
  const now = new Date().toISOString()

  return {
    id,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: SOURCE,
    fromVersionId: 'version-one',
    inputs: { scale: 2 },
    outputs: [],
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function entryOf(id: string, isDone = false, status: ToolStatus = 'queued'): ToolRunEntry {
  return { record: { ...recordOf(id), status }, error: null, isDone }
}

function mapsOf(
  metas: ToolRunMeta[],
  entries: [string, ToolRunEntry][] = [['run-one', entryOf('run-one')]],
) {
  return {
    metas: new Map(
      metas.map((value, index) => {
        return [entries[index]?.[0] ?? `run-${String(index)}`, value]
      }),
    ),
    entries: new Map(entries),
  }
}

describe('activeRunRecordOf', () => {
  it('returns the active run for the same version, tool and options', () => {
    const meta = metaFor(body({ scale: 2 }))
    const maps = mapsOf([meta])

    expect(activeRunRecordOf({ ...maps, meta })?.id).toBe('run-one')
  })

  it('ignores a run with different options', () => {
    const meta = metaFor(body({ scale: 4 }))
    const maps = mapsOf([metaOfRecord('run-one', body({ scale: 2 }))])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })

  it('ignores a run on another version', () => {
    const first = body({ scale: 2 })
    const meta = metaFor({ ...first, fromVersionId: 'version-two' })
    const maps = mapsOf([metaOfRecord('run-one', first)])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })

  it('ignores a finished run', () => {
    const meta = metaFor(body({ scale: 2 }))
    const maps = mapsOf([meta], [['run-one', entryOf('run-one', true, 'completed')]])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })

  it('ignores a completed run whose selection has not finished', () => {
    const meta = metaFor(body({ scale: 2 }))
    const maps = mapsOf([meta], [['run-one', entryOf('run-one', false, 'completed')]])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })

  it.each(['failed', 'cancelled'] as const)('ignores a %s run', (status) => {
    const meta = metaFor(body({ scale: 2 }))
    const maps = mapsOf([meta], [['run-one', entryOf('run-one', false, status)]])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })

  it('ignores a run for another record', () => {
    const request = body({ scale: 2 })
    const meta = metaFor(request)

    const other = metaOfRecord(
      'run-one',
      {
        ...request,
        source: { recordKind: 'image', recordId: 'record-two', outputId: 'output-two' },
      },
      'record-two',
    )

    const maps = mapsOf([other])

    expect(activeRunRecordOf({ ...maps, meta })).toBeNull()
  })
})

function metaOfRecord(id: string, request: ToolCreateBody, recordId = 'record-one'): ToolRunMeta {
  return {
    recordId,
    itemId: id,
    kind: 'upscale',
    label: 'Upscale',
    body: request,
  }
}
