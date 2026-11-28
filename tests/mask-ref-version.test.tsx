// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskRefRowTile } from '@/features/tools/mask/mask-ref-row-tile'

import { upload } from './helpers/validation-fixtures'

const mock = vi.hoisted(() => {
  return {
    stack: null as EditStack | null,
    next: null as UploadItem | null,
  }
})

vi.mock('@/features/media-picker/references/use-record-versions', () => {
  return {
    useRecordVersions: () => {
      return mock.stack
    },
  }
})

vi.mock('@/lib/api/images', () => {
  return {
    createImageOutputUpload: vi.fn(() => {
      return Promise.resolve(mock.next)
    }),
  }
})

vi.mock('@/lib/api/uploads', () => {
  return {
    linkGenerationFile: vi.fn(() => {
      return Promise.resolve(mock.next)
    }),
  }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const RECORD_ID = 'rec1'

function version(id: string, label: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `${id}.png`,
    width: 1024,
    height: 1024,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackOf(versions: EditVersion[]): EditStack {
  const [cover] = versions

  if (cover === undefined) {
    throw new Error('A stack needs one version')
  }

  return { recordId: RECORD_ID, coverId: cover.id, versions }
}

const REF_UPLOAD = upload('u1', 'image', {
  sourceRecordId: RECORD_ID,
  refVersionId: 'v1',
})

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  mock.next = null
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('mask ref version chip', () => {
  it('stays hidden when the source has one version', () => {
    mock.stack = stackOf([version('v1', 'Original')])

    render(
      <MaskRefRowTile
        row={{
          id: 'u1',
          label: 'Image 2',
          index: 0,
          usageCount: 0,
          areaNumbers: [],
          upload: REF_UPLOAD,
        }}
        onRequestRemove={vi.fn()}
        onReplaceVersion={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: /choose a reference version/u })).toBeNull()
  })

  it('replaces the ref with the chosen version', async () => {
    mock.stack = stackOf([version('v1', 'Original'), version('v2', 'Upscale')])
    mock.next = upload('u2', 'image', { sourceRecordId: RECORD_ID, refVersionId: 'v2' })
    const onReplaceVersion = vi.fn<(id: string, item: UploadItem) => void>()

    render(
      <MaskRefRowTile
        row={{
          id: 'u1',
          label: 'Image 2',
          index: 0,
          usageCount: 0,
          areaNumbers: [],
          upload: REF_UPLOAD,
        }}
        onRequestRemove={vi.fn()}
        onReplaceVersion={onReplaceVersion}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /choose a reference version/u }))

    const row = await screen.findByText(/Upscale/u)

    fireEvent.click(row)

    await waitFor(() => {
      expect(onReplaceVersion).toHaveBeenCalledWith('u1', mock.next)
    })
  })
})
