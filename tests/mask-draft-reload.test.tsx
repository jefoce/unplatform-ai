// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'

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

/**
 * Rebuilds the area document from a stored version 1 draft, as the contract will.
 */
function migrateMaskDraft(value: unknown): MaskDoc | null {
  const state = value as {
    schemaVersion?: number
    maskFiles?: string[]
    maskPrimaryImageId?: string | null
  }

  if (state.schemaVersion === 2) {
    return value as MaskDoc
  }

  const files = state.maskFiles ?? []

  if (files.length === 0 || isNil(state.maskPrimaryImageId)) {
    return null
  }

  return {
    schemaVersion: 2,
    primaryImageId: state.maskPrimaryImageId,
    primaryVersionId: null,
    areas: files.map((maskFile, index) => {
      return {
        id: `area-${String(index)}`,
        shape: 'brush' as const,
        rect: null,
        maskFile,
        refId: null,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      }
    }),
  }
}

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    migrateMaskDraft,
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: () => {
      return []
    },
  }
})

vi.mock('@/core/mask/prompt', () => {
  return {
    areaBodiesOf: () => {
      return new Map()
    },
    areaPromptLine: () => {
      return ''
    },
    buildMaskPrompt: ({ userText }: { userText: string }) => {
      return { prompt: userText, areaLines: [] }
    },
  }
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
  it('migrates version 1 mask files into brush areas and keeps the MASK card', async () => {
    mocks.loadMaskFiles.mockResolvedValue([MASK_PNG])
    seedDraft()

    const store = await renderRestored()

    await waitFor(() => {
      expect(store.getState().masks).toEqual([MASK_PNG])
    })

    const doc = store.getState().maskDoc

    expect(
      doc?.areas.map((area) => {
        return area.maskFile
      }),
    ).toEqual(['mask-one'])

    expect(store.getState().maskPrimaryImageId).toBe('primary')
    expect(screen.getByText('MASK')).toBeDefined()
  })

  it('removes the area when its brush file is gone and keeps mask mode', async () => {
    const { ApiError } = await import('@/lib/fetcher')

    mocks.loadMaskFiles.mockRejectedValue(new ApiError({ status: 404, message: 'missing' }))
    seedDraft()

    const store = await renderRestored()

    await waitFor(() => {
      expect(store.getState().maskDoc?.areas).toEqual([])
    })

    expect(store.getState().maskPrimaryImageId).toBe('primary')
    expect(store.getState().masks).toEqual([])
  })
})
