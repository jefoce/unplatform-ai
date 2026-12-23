// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { EditStripRow } from '@/features/history/details/EditStripRow'
import type * as ImagesApi from '@/lib/api/images'

const mocks = vi.hoisted(() => {
  return { getImage: vi.fn() }
})

vi.mock('@/lib/api/images', async (importOriginal) => {
  const original = await importOriginal<typeof ImagesApi>()

  return { ...original, getImage: mocks.getImage }
})

function generation(): ImageRecord {
  return {
    id: 'generation-separator',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'seedream-5.0-flash', title: 'Seedream', slug: 'seedream' },
    input: {
      presetId: 'seedream-5.0-flash',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
      maskSourceRecordId: 'source-record',
      maskPrimaryImageId: 'primary-1',
      maskDoc: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.04,
      actualUsd: 0.04,
      priceSource: 'mock',
      billed: true,
    },
  }
}

function version(): EditVersion {
  return {
    id: 'version-separator',
    parentId: 'parent-version',
    toolId: 'mask',
    file: 'edits/source/version-separator.png',
    width: 512,
    height: 512,
    hasAlpha: false,
    durationSec: 5,
    epUsed: 'cpu',
    generationId: 'generation-separator',
    label: 'Mask edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function renderRow(): void {
  const row: EditTreeRow = {
    version: version(),
    number: 2,
    fromNumber: null,
    label: 'V2 · Mask edit',
    isChild: false,
  }

  render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
      }}
    >
      <EditStripRow
        row={row}
        isCover={false}
        isCurrent={false}
        recordKind="image"
        isCompact={false}
        onOpen={() => {}}
        onPreview={() => {}}
        onCopy={() => {}}
        onSetCover={() => {}}
        onDelete={() => {}}
      />
    </SWRConfig>,
  )
}

beforeEach(() => {
  mocks.getImage.mockReset()
  mocks.getImage.mockResolvedValue(generation())
})

afterEach(() => {
  cleanup()
})

describe('version row separator spacing', () => {
  it('keeps one space on each side of the size line dot', async () => {
    renderRow()

    await waitFor(() => {
      expect(document.querySelector('[data-version-price]')).not.toBeNull()
    })

    const separator = document.querySelector('[data-version-separator]')

    expect(screen.getByText('·', { selector: '[data-version-separator]' })).toBeDefined()
    expect(separator?.textContent).toBe(' · ')
    expect(separator?.className).toContain('whitespace-pre')
    expect(document.querySelector('[data-version-duration]')?.className).toContain('whitespace-pre')
    expect(document.querySelector('[data-version-provider]')?.className).toContain('whitespace-pre')
  })
})
