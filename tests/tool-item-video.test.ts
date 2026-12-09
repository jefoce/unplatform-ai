import { describe, expect, it } from 'vitest'

import { applyFilters } from '../src/core/feed/history-filters'
import type { EditVersion } from '../src/core/schemas/edit-stack'
import type { GeneratorTab } from '../src/core/schemas/generation-record'
import type { ToolRecord } from '../src/core/schemas/tool-record'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { uploadGeneration } from '../src/server/jobs/tool-item-video'

const NOW = '2026-01-01T00:00:00.000Z'
const UPLOAD_ID = 'upload-one'

function toolRecord(tab: GeneratorTab): ToolRecord {
  return {
    id: 'record-one',
    createdAt: NOW,
    updatedAt: NOW,
    role: 'upscale_video',
    engine: 'builtin',
    source: { uploadId: UPLOAD_ID },
    inputs: { scale: 2 },
    outputs: [],
    status: 'saving',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    origin: { kind: 'tool', tool: 'upscale', options: { tab } },
  }
}

function upload(): UploadItem {
  return {
    id: UPLOAD_ID,
    source: 'file',
    kind: 'video',
    mime: 'video/mp4',
    ext: 'mp4',
    originalName: 'clip.mp4',
    sizeBytes: 1024,
    createdAt: NOW,
  }
}

const RESULT: EditVersion = {
  id: 'version-one',
  parentId: null,
  toolId: 'record-one',
  file: 'record-one.mp4',
  width: 1280,
  height: 720,
  hasAlpha: false,
  durationSec: 4,
  label: 'Upscale',
  createdAt: NOW,
  status: 'completed',
}

describe('upload generation slots', () => {
  it('stores a frames upload in the start frame and no references', () => {
    const record = uploadGeneration({
      record: toolRecord('frames'),
      upload: upload(),
      result: RESULT,
    })

    expect(record.input.tab).toBe('frames')
    expect(record.input.frames.start).toBe(UPLOAD_ID)
    expect(record.input.frames.end).toBeNull()
    expect(record.input.references).toEqual([])

    expect(
      applyFilters([record], { mode: 'frames' }).map((entry) => {
        return entry.id
      }),
    ).toEqual([record.id])
  })

  it('stores a references upload only in the references slot', () => {
    const record = uploadGeneration({
      record: toolRecord('references'),
      upload: upload(),
      result: RESULT,
    })

    expect(record.input.tab).toBe('references')
    expect(record.input.frames).toEqual({ start: null, end: null })
    expect(record.input.references).toEqual([UPLOAD_ID])

    expect(
      applyFilters([record], { mode: 'references' }).map((entry) => {
        return entry.id
      }),
    ).toEqual([record.id])
  })
})
