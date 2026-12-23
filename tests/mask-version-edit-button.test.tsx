// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { MaskDoc } from '@/core/mask/areas'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { EditStripRow } from '@/features/history/details/EditStripRow'
import type * as ImagesApi from '@/lib/api/images'
import { MASK_EDIT_UNAVAILABLE } from '@/lib/mask-version-edit'

const mocks = vi.hoisted(() => {
  return { getImage: vi.fn() }
})

vi.mock('@/lib/api/images', async (importOriginal) => {
  const original = await importOriginal<typeof ImagesApi>()

  return { ...original, getImage: mocks.getImage }
})

function maskDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'primary-1',
    primaryVersionId: null,
    areas: [],
  }
}

function generation(mask: MaskDoc | null): ImageRecord {
  return {
    id: 'generation-1',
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
      maskPrimaryImageId: mask === null ? null : 'primary-1',
      maskDoc: mask,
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

function version(overrides: Partial<EditVersion>): EditVersion {
  return {
    id: 'version-1',
    parentId: 'parent-version',
    toolId: 'mask',
    file: 'edits/source/version-1.png',
    width: 512,
    height: 512,
    hasAlpha: true,
    label: TOOL_CATALOG.mask.label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    ...overrides,
  }
}

function rowOf(entry: EditVersion, isChild = false): EditTreeRow {
  if (isChild) {
    return { version: entry, number: 3, fromNumber: null, label: entry.label, isChild: true }
  }

  return { version: entry, number: 2, fromNumber: 1, label: entry.label, isChild: false }
}

function renderRow(entry: EditVersion, isChild = false, isCover = false): void {
  render(
    <EditStripRow
      row={rowOf(entry, isChild)}
      isCover={isCover}
      isCurrent={false}
      recordKind="image"
      isCompact={false}
      onOpen={() => {}}
      onPreview={() => {}}
      onCopy={() => {}}
      onSetCover={() => {}}
      onDelete={() => {}}
    />,
  )
}

beforeEach(() => {
  mocks.getImage.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('mask version edit button', () => {
  it('enables the button when the generation keeps its mask doc', async () => {
    mocks.getImage.mockResolvedValue(generation(maskDoc()))
    renderRow(version({ generationId: 'gen-enabled' }))

    const button = screen.getByRole('button', { name: 'Edit mask' })

    await waitFor(() => {
      expect(button.getAttribute('disabled')).toBeNull()
    })

    expect(button.getAttribute('title')).toBeNull()
  })

  it('renders an empty edit slot on a version that is not a mask edit', () => {
    renderRow(version({ id: 'version-upscale', label: 'Upscale 4x', toolId: 'upscale' }))

    expect(screen.queryByRole('button', { name: 'Edit mask' })).toBeNull()
    expect(document.querySelector('[data-edit-empty]')).not.toBeNull()
  })

  it('disables a legacy mask version without a generation link and shows the reason', async () => {
    renderRow(version({ id: 'version-legacy', generationId: undefined }))

    const button = screen.getByRole('button', { name: 'Edit mask' })
    const trigger = document.querySelector('[data-mask-edit-trigger]')

    if (trigger === null) {
      throw new Error('mask edit trigger missing')
    }

    expect(button.getAttribute('disabled')).not.toBeNull()
    expect(trigger.getAttribute('tabindex')).toBe('0')
    expect(trigger.getAttribute('aria-disabled')).toBe('true')

    fireEvent.focus(trigger)

    expect((await screen.findByRole('tooltip')).textContent).toBe(MASK_EDIT_UNAVAILABLE)
  })

  it('disables a mask version whose generation lost its mask doc', async () => {
    mocks.getImage.mockResolvedValue(generation(null))
    renderRow(version({ id: 'version-no-doc', generationId: 'gen-no-doc' }))

    const button = screen.getByRole('button', { name: 'Edit mask' })

    await waitFor(() => {
      expect(mocks.getImage).toHaveBeenCalledWith('gen-no-doc')
    })

    expect(button.getAttribute('disabled')).not.toBeNull()
    expect(button.parentElement?.getAttribute('aria-disabled')).toBe('true')
  })
})

describe('version row cover state', () => {
  it('marks the active cover button pressed and green without a Cover label', () => {
    renderRow(version({ id: 'cover-row' }), false, true)

    const cover = screen.getByRole('button', { name: 'Set Mask edit as cover' })

    expect(cover.getAttribute('aria-pressed')).toBe('true')
    expect(cover.className).toContain('text-accent')
    expect(document.querySelector('[data-version-cover-label]')).toBeNull()
  })

  it('leaves a non-cover button unpressed and unaccented', () => {
    renderRow(version({ id: 'no-cover-row' }))

    const cover = screen.getByRole('button', { name: 'Set Mask edit as cover' })

    expect(cover.getAttribute('aria-pressed')).toBe('false')
    expect(cover.className).not.toContain('text-accent')
  })

  it('says Cover on the active row tooltip', async () => {
    renderRow(version({ id: 'cover-tooltip' }), false, true)

    const cover = screen.getByRole('button', { name: 'Set Mask edit as cover' })

    fireEvent.focus(cover)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Cover')
  })

  it('says Set as cover on a row that is not the cover', async () => {
    renderRow(version({ id: 'set-cover-tooltip' }))

    const cover = screen.getByRole('button', { name: 'Set Mask edit as cover' })

    fireEvent.focus(cover)

    expect((await screen.findByRole('tooltip')).textContent).toBe('Set as cover')
  })
})

describe('mask version row price', () => {
  it('shows the generation cost on the second line after the size', async () => {
    mocks.getImage.mockResolvedValue(generation(maskDoc()))
    renderRow(version({ generationId: 'gen-price' }))

    const price = await screen.findByText(/\$0\.04/)
    const meta = document.querySelector('[data-version-size]')

    expect(price.getAttribute('data-version-price')).not.toBeNull()
    expect(price.className).toContain('text-fg-2')
    expect(price.className).not.toContain('border')
    expect(meta?.textContent).toContain('512×512 · $0.04')
    expect(document.querySelector('[data-price-pill]')).toBeNull()
  })

  it('keeps the full label in the title for the end-only truncation', () => {
    mocks.getImage.mockResolvedValue(generation(maskDoc()))
    renderRow(version({ generationId: 'gen-label' }))

    const label = document.querySelector('[data-version-label]')

    expect(label?.getAttribute('title')).toBe('Mask edit from V1')
  })

  it('starts with the price and no stray separator when the size is missing', async () => {
    mocks.getImage.mockResolvedValue(generation(maskDoc()))

    renderRow(
      version({
        id: 'no-size',
        generationId: 'gen-no-size',
        width: 0,
        height: 0,
        durationSec: 5,
        epUsed: 'cpu',
      }),
    )

    await waitFor(() => {
      expect(document.querySelector('[data-version-price]')).not.toBeNull()
    })

    const meta = document.querySelector('[data-version-size]')

    expect(meta?.textContent).toBe('$0.04 · 5 s · CPU')
  })

  it('shows no price on the Raw model output child', () => {
    mocks.getImage.mockResolvedValue(generation(maskDoc()))
    renderRow(version({ id: 'full-output', generationId: 'gen-price', hidden: true }), true)

    expect(document.querySelector('[data-price-pill]')).toBeNull()
    expect(document.querySelector('[data-version-price]')).toBeNull()
  })
})
