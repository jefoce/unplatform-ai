// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { upload } from './helpers/validation-fixtures'

const DRAFT_KEY = 'unplatform-ai:image-draft'
const MASK_PNG = 'data:image/png;base64,AAAA'

const mocks = vi.hoisted(() => {
  return {
    loadMaskFiles: vi.fn(),
    saveMaskFiles: vi.fn(),
    deleteMaskFiles: vi.fn(),
    maskFileUrl: vi.fn((id: string) => {
      return `/api/masks/${id}`
    }),
  }
})

vi.mock('@/lib/api/masks', () => {
  return mocks
})

vi.mock('sonner', () => {
  return { toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }
})

function waitForRehydrate(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

function seedDraft(): void {
  window.localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      state: {
        presetId: 'seedream-5-0-flash',
        prompt: 'paint the subject',
        count: 1,
        aspectRatio: '1:1',
        resolution: '1K',
        quality: null,
        background: null,
        references: [],
        maskPrimaryImageId: 'primary',
        maskRefIds: [],
        maskFiles: ['mask-one'],
        seed: null,
      },
      version: 1,
    }),
  )
}

async function renderRestored() {
  const { useImageGeneratorStore } = await import('@/features/image-generator/store')
  const { useMaskDraft } = await import('@/features/image-generator/use-mask-draft')
  const { ImageReferences } = await import('@/features/image-generator/ImageReferences')

  await waitForRehydrate()

  useImageGeneratorStore.setState({ uploadsById: { primary: upload('primary', 'image') } })

  function Harness() {
    useMaskDraft()

    return <ImageReferences />
  }

  render(<Harness />)

  return useImageGeneratorStore
}

beforeEach(() => {
  window.localStorage.clear()
  vi.resetModules()
  vi.clearAllMocks()
  mocks.deleteMaskFiles.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('mask draft persistence', () => {
  it('restores the mask ids after a reload and keeps the MASK card', async () => {
    mocks.loadMaskFiles.mockResolvedValue([MASK_PNG])
    seedDraft()

    const store = await renderRestored()

    await waitFor(() => {
      expect(store.getState().masks).toEqual([MASK_PNG])
    })

    expect(mocks.loadMaskFiles).toHaveBeenCalledWith(['mask-one'])
    expect(store.getState().maskPrimaryImageId).toBe('primary')
    expect(store.getState().maskFiles).toEqual(['mask-one'])
    expect(screen.getByText('MASK')).toBeDefined()
  })

  it('clears mask mode when the stored file is gone', async () => {
    const { ApiError } = await import('@/lib/fetcher')

    mocks.loadMaskFiles.mockRejectedValue(new ApiError({ status: 404, message: 'missing' }))
    seedDraft()

    const store = await renderRestored()

    await waitFor(() => {
      expect(store.getState().maskPrimaryImageId).toBeNull()
    })

    expect(store.getState().maskFiles).toEqual([])
    expect(store.getState().masks).toEqual([])
    expect(mocks.deleteMaskFiles).toHaveBeenCalledWith(['mask-one'])
  })
})
