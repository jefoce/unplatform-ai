// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useImageSubmit } from '@/features/image-generator/use-image-submit'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { upload } from './helpers/validation-fixtures'

const noopResolve = () => {}

const mocks = vi.hoisted(() => {
  return {
    createImage: vi.fn(() => {
      return Promise.resolve({})
    }),
    refreshImages: vi.fn(() => {
      return Promise.resolve()
    }),
  }
})

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    migrateMaskDraft: (value: unknown) => {
      return value as MaskDoc | null
    },
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: (doc: MaskDoc) => {
      const counts = new Map<string, number>()

      for (const area of doc.areas) {
        if (area.refId !== null) {
          counts.set(area.refId, (counts.get(area.refId) ?? 0) + 1)
        }
      }

      return [...counts].map(([refId, count]) => {
        return { refId, count }
      })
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

vi.mock('@/lib/api/images', () => {
  return { createImage: mocks.createImage }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: mocks.refreshImages }
})

vi.mock('@/lib/api/credits', () => {
  return {
    refreshCredits: () => {
      return Promise.resolve()
    },
  }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

afterEach(() => {
  cleanup()
  mocks.createImage.mockClear()
  mocks.refreshImages.mockClear()
})

describe('useImageSubmit', () => {
  it('keeps the prompt and references after the server accepts the record', async () => {
    let resolveCreate = noopResolve

    mocks.createImage.mockImplementationOnce(() => {
      return new Promise((resolve) => {
        resolveCreate = () => {
          resolve({})
        }
      })
    })

    useImageGeneratorStore.setState({
      prompt: 'a cat',
      references: ['ref-1'],
      uploadsById: { 'ref-1': upload('ref-1', 'image') },
    })

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    act(() => {
      void result.current.submit()
    })

    expect(useImageGeneratorStore.getState().prompt).toBe('a cat')
    expect(useImageGeneratorStore.getState().references).toEqual(['ref-1'])

    await act(async () => {
      resolveCreate()
    })

    expect(useImageGeneratorStore.getState().prompt).toBe('a cat')
    expect(useImageGeneratorStore.getState().references).toEqual(['ref-1'])
  })

  it('keeps the prompt when the server rejects the record', async () => {
    mocks.createImage.mockImplementationOnce(() => {
      return Promise.reject(new Error('Rejected'))
    })

    useImageGeneratorStore.setState({ prompt: 'a cat' })

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    await act(async () => {
      await result.current.submit()
    })

    expect(useImageGeneratorStore.getState().prompt).toBe('a cat')
  })
})

describe('useImageSubmit with a mask', () => {
  it('sends the mask set when mask mode is on', async () => {
    useImageGeneratorStore.setState({
      presetId: SEEDREAM_5_FLASH.id,
      prompt: 'a cat',
      references: [],
      maskPrimaryImageId: 'primary',
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: 'primary',
        primaryVersionId: null,
        areas: [
          {
            id: 'area-1',
            shape: 'brush',
            rect: null,
            maskFile: 'mask-one',
            refId: 'extra',
            refVersionId: null,
            createdAt: new Date(0).toISOString(),
          },
        ],
      },
      masks: ['data:image/png;base64,AAAA'],
    })

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    await act(async () => {
      await result.current.submit()
    })

    expect(mocks.createImage).toHaveBeenCalledWith(
      expect.objectContaining({
        maskPrimaryImageId: 'primary',
        maskRefIds: ['extra'],
        masks: ['data:image/png;base64,AAAA'],
      }),
      expect.any(String),
    )
  })

  it('refreshes every image key after a successful submit', async () => {
    useImageGeneratorStore.setState({ prompt: 'a cat' })

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    await act(async () => {
      await result.current.submit()
    })

    await waitFor(() => {
      expect(mocks.refreshImages).toHaveBeenCalledTimes(1)
    })
  })
})
