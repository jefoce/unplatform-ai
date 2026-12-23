// @vitest-environment jsdom
import { waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IMAGE_PRESETS } from '@/core/presets/image'
import { dropImageReference } from '@/features/image-generator/drop-image-reference'
import { currentImagePreset, imageReferenceMax } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { acceptsReferenceDrop } from '@/features/shared/drop-reference'
import type * as UploadsApi from '@/lib/api/uploads'

import { record } from './helpers/history'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return { linkGenerationFile: vi.fn() }
})

vi.mock('@/lib/api/uploads', async (importOriginal) => {
  const actual = await importOriginal<typeof UploadsApi>()

  return { ...actual, linkGenerationFile: mocks.linkGenerationFile }
})

const RECORD = record('history-record')

function historyDrop() {
  return { kind: 'record', record: RECORD, versionId: 'v1' }
}

beforeEach(() => {
  vi.clearAllMocks()

  useImageGeneratorStore.setState({
    presetId: IMAGE_PRESETS[0].id,
    references: [],
    uploadsById: {},
  })
})

afterEach(() => {
  useImageGeneratorStore.setState({ references: [], uploadsById: {} })
})

describe('image reference history drop', () => {
  it('accepts a valid history record and rejects invalid payloads in the shared rule', () => {
    expect(acceptsReferenceDrop(historyDrop())).toBe(true)
    expect(acceptsReferenceDrop({ kind: 'record' })).toBe(false)
    expect(acceptsReferenceDrop({ kind: 'unknown' })).toBe(false)
  })

  it('adds an image linked from a dropped history record', async () => {
    const linked = upload('linked-image', 'image')

    mocks.linkGenerationFile.mockResolvedValue(linked)

    dropImageReference(historyDrop())

    await waitFor(() => {
      expect(useImageGeneratorStore.getState().references).toEqual([linked.id])
    })

    expect(mocks.linkGenerationFile).toHaveBeenCalledWith({
      generationId: RECORD.id,
      versionId: 'v1',
    })
  })

  it('rejects a record linked as an unsupported kind', async () => {
    mocks.linkGenerationFile.mockResolvedValue(upload('linked-video', 'video'))

    dropImageReference(historyDrop())

    await waitFor(() => {
      expect(mocks.linkGenerationFile).toHaveBeenCalledTimes(1)
    })

    expect(useImageGeneratorStore.getState().references).toEqual([])
  })

  it('rejects a record when the image reference slots are full', async () => {
    const preset = currentImagePreset(IMAGE_PRESETS[0].id)
    const full = imageReferenceMax(preset)
    const existing = upload('full', 'image')
    const linked = upload('linked-over-cap', 'image')

    mocks.linkGenerationFile.mockResolvedValue(linked)

    useImageGeneratorStore.setState({
      references: Array.from({ length: full }, (_, index) => {
        return `${existing.id}-${String(index)}`
      }),
      uploadsById: uploadsOf(existing),
    })

    dropImageReference(historyDrop())

    await waitFor(() => {
      expect(mocks.linkGenerationFile).toHaveBeenCalledTimes(1)
    })

    expect(useImageGeneratorStore.getState().references).not.toContain(linked.id)
  })
})
