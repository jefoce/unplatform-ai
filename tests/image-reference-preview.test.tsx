// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import { ImageReferences } from '@/features/image-generator/ImageReferences'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closePreview, usePreviewStore } from '@/features/preview/preview-store'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { registerOpenRecordAtVersion } from '@/lib/open-record-at-version'

import { upload, uploadsOf } from './helpers/validation-fixtures'

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: (doc: MaskDoc) => {
      return doc.areas
        .filter((area) => {
          return area.refId !== null
        })
        .map((area) => {
          return { refId: area.refId ?? '', count: 1 }
        })
    },
  }
})

const first = upload('image-1', 'image')
const second = upload('image-2', 'image')

let unregister = () => {}

beforeEach(() => {
  useImageGeneratorStore.setState({
    references: [first.id, second.id],
    uploadsById: uploadsOf(first, second),
    maskPrimaryImageId: null,
  })

  useMaskRegionsStore.setState({ regions: [] })
  unregister = registerOpenRecordAtVersion(applyOpenRecordAtVersion)
})

afterEach(() => {
  unregister()
  cleanup()
  closePreview()
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.getState().close()
})

describe('image reference chip size', () => {
  it('renders each chip at 64 px', () => {
    render(<ImageReferences />)

    const row = document.querySelector('[data-image-references]')
    const chips = row?.querySelectorAll(':scope > div')

    expect(chips).toHaveLength(2)

    for (const chip of chips ?? []) {
      expect(chip.className).toContain('size-16')
    }
  })

  it('renders the references row at 64 px', () => {
    render(<ImageReferences />)

    const row = document.querySelector('[data-image-references]')

    expect(row?.className).toContain('h-16')
  })
})

function linkDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: first.id,
    primaryVersionId: null,
    areas: [
      {
        id: 'area-1',
        shape: 'brush',
        rect: null,
        maskFile: 'mask-1',
        refId: second.id,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

describe('mask reference panel', () => {
  it('shows linked refs as a quad instead of separate tiles', () => {
    useImageGeneratorStore.setState({
      maskPrimaryImageId: first.id,
      maskDoc: linkDoc(),
    })

    useMaskRegionsStore.setState({
      regions: [{ index: 1, maskId: 'mask-1', refIds: [second.id] }],
    })

    render(<ImageReferences />)

    const row = document.querySelector('[data-image-references]')
    const quad = row?.querySelector('[data-mask-linked-refs]')

    expect(row?.querySelector('[data-mask-reference-card]')).toBeTruthy()
    expect(quad?.querySelectorAll('button')).toHaveLength(1)
    expect(row?.querySelectorAll('[data-reference-id]')).toHaveLength(0)
  })
})

describe('image reference chip preview', () => {
  it('opens the clicked chip in order and removes it through the preview action', () => {
    render(<ImageReferences />)

    fireEvent.click(screen.getByRole('button', { name: 'Preview image-2.png' }))

    const request = usePreviewStore.getState().request

    if (isNil(request)) {
      throw new Error('preview request missing')
    }

    expect(
      request.items.map((item) => {
        return item.id
      }),
    ).toEqual(['image-1', 'image-2'])

    expect(request.index).toBe(1)
    expect(request.allowUse).toBe(false)
    expect(request.actions?.available?.(second)).toEqual(['remove', 'replace'])

    act(() => {
      request.actions?.remove?.(second)
    })

    expect(useImageGeneratorStore.getState().references).toEqual(['image-1'])
  })

  it('opens the source record at the referenced version', () => {
    const linked = upload('image-1', 'image', {
      sourceRecordId: 'record-9',
      refVersionId: 'v3',
    })

    useImageGeneratorStore.setState({
      references: [linked.id],
      uploadsById: uploadsOf(linked),
    })

    render(<ImageReferences />)
    fireEvent.click(screen.getByRole('button', { name: 'Preview image-1.png' }))

    expect(useHistoryViewerStore.getState().selectedId).toBe('record-9')
    expect(useHistoryViewerStore.getState().selectedKind).toBe('image')

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-9',
      versionId: 'v3',
    })

    expect(usePreviewStore.getState().request).toBeNull()
  })
})
