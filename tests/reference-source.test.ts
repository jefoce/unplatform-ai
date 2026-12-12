// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import {
  referenceSourceFor,
  rememberEditVersions,
  useHistoryVersionStore,
} from '@/features/shared/history-version-store'
import { historyDragPayload } from '@/features/shared/pointer-drag-payload'
import { videoItem } from '@/lib/feed/output-items'

import { record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'

const RECORD_ID = 'reference-source-record'
const COVER_ID = 'version-5'

function itemWithStack() {
  return videoItem({ ...record(RECORD_ID), edits: { count: 5, coverId: COVER_ID } })
}

function version(params: { id: string; toolId: string; parentId: string | null }): EditVersion {
  return {
    id: params.id,
    parentId: params.parentId,
    toolId: params.toolId,
    file: `${params.id}.png`,
    width: 100,
    height: 100,
    hasAlpha: false,
    label: params.id,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

beforeEach(() => {
  useHistoryVersionStore.getState().clear()
})

describe('referenceSourceFor', () => {
  it('takes the viewed version of the same record', () => {
    useHistoryVersionStore.getState().openVersion({ recordId: RECORD_ID, versionId: 'version-3' })

    expect(referenceSourceFor(itemWithStack())).toEqual({
      recordId: RECORD_ID,
      versionId: 'version-3',
    })
  })

  it('resolves a viewed run id to the version the run wrote', () => {
    rememberEditVersions(RECORD_ID, [
      version({ id: COVER_ID, toolId: 'root', parentId: null }),
      version({ id: 'v2', toolId: 'run-1', parentId: COVER_ID }),
    ])

    useHistoryVersionStore.getState().openVersion({ recordId: RECORD_ID, versionId: 'run-1' })

    expect(referenceSourceFor(itemWithStack())).toEqual({
      recordId: RECORD_ID,
      versionId: 'v2',
    })
  })

  it('falls back to the cover without a viewed version', () => {
    expect(referenceSourceFor(itemWithStack())).toEqual({
      recordId: RECORD_ID,
      versionId: COVER_ID,
    })
  })

  it('ignores a version viewed on another record', () => {
    useHistoryVersionStore.getState().openVersion({ recordId: 'other-record', versionId: 'v3' })

    expect(referenceSourceFor(itemWithStack())).toEqual({
      recordId: RECORD_ID,
      versionId: COVER_ID,
    })
  })

  it('returns the record alone when it has no stack', () => {
    expect(referenceSourceFor(videoItem(record(RECORD_ID)))).toEqual({ recordId: RECORD_ID })
  })
})

describe('historyDragPayload', () => {
  it('pins a video drag to the selected version', () => {
    useHistoryVersionStore.getState().openVersion({ recordId: RECORD_ID, versionId: 'version-3' })

    expect(historyDragPayload(itemWithStack())).toMatchObject({
      kind: 'record',
      versionId: 'version-3',
    })
  })

  it('pins an image drag to the selected version', () => {
    const item = imageItem()

    useHistoryVersionStore.getState().openVersion({ recordId: item.recordId, versionId: 'v3' })

    expect(historyDragPayload(item)).toEqual({
      kind: 'output',
      recordId: item.recordId,
      outputId: item.id,
      versionId: 'v3',
    })
  })
})
