// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useGenerate } from '@/features/generator/generate/use-generate'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useImageSubmit } from '@/features/image-generator/use-image-submit'
import { ErrorIndicator } from '@/features/shared/ErrorIndicator'
import { ApiError } from '@/lib/fetcher'

import { record } from './helpers/history'

const mocks = vi.hoisted(() => {
  return {
    createGeneration: vi.fn(),
    createImage: vi.fn(),
    requestNotifications: vi.fn(),
    refreshHistoryFeeds: vi.fn(async () => {}),
    refreshCredits: vi.fn(async () => {}),
    refreshImages: vi.fn(async () => {}),
    toast: vi.fn(),
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
  }
})

vi.mock('@/lib/platform', () => {
  return {
    getPlatform: async () => {
      return { requestNotifications: mocks.requestNotifications }
    },
  }
})

vi.mock('@/lib/api/generations', () => {
  return { createGeneration: mocks.createGeneration }
})

vi.mock('@/lib/api/images', () => {
  return { createImage: mocks.createImage }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: mocks.refreshHistoryFeeds }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: mocks.refreshCredits }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: mocks.refreshImages }
})

vi.mock('sonner', () => {
  const toast = Object.assign(mocks.toast, {
    error: mocks.toastError,
    success: mocks.toastSuccess,
  })

  return { toast }
})

function showIndicator(error: unknown): void {
  render(<ErrorIndicator messages={[error as never]} />)
  fireEvent.click(screen.getByRole('button', { name: '1 errors' }))
}

function detailText(): string {
  return document.querySelector('pre')?.textContent ?? ''
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => {
    return { addEventListener: vi.fn(), matches: false, removeEventListener: vi.fn() }
  })

  mocks.createGeneration.mockReset()
  mocks.createImage.mockReset()
  mocks.toast.mockReset()
  mocks.toastError.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.requestNotifications.mockReset()
  mocks.createGeneration.mockResolvedValue(record('generated'))
  mocks.createImage.mockResolvedValue({})
  useGeneratorStore.getState().reset()

  useGeneratorStore.setState({
    prompts: { frames: 'a cat', references: '', edit: '', unknown: '' },
  })

  useImageGeneratorStore.setState({
    presetId: 'gemini-3.1-flash-image',
    prompt: 'a cat',
    references: [],
    uploadsById: {},
    maskPrimaryImageId: null,
    maskDoc: null,
    masks: [],
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('video submit error feedback', () => {
  it('keeps the validation reason in the video toast and indicator with raw details', async () => {
    const reason = 'Reference 1 is missing. Relink or remove it.'

    mocks.createGeneration.mockRejectedValue(
      new ApiError({ status: 400, message: 'Invalid request', details: [reason] }),
    )

    const { result } = renderHook(() => {
      return useGenerate({ canSubmit: true })
    })

    await act(async () => {
      await result.current.generate()
    })

    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining(reason))
    expect(result.current.error).not.toBeNull()

    showIndicator(result.current.error)

    expect(screen.getByText(reason)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(detailText()).toContain(reason)
  })

  it('keeps the network reason in the video toast and details', async () => {
    mocks.createGeneration.mockRejectedValue(new TypeError('Failed to fetch'))

    const { result } = renderHook(() => {
      return useGenerate({ canSubmit: true })
    })

    await act(async () => {
      await result.current.generate()
    })

    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('Failed to fetch'))
    expect(result.current.error).not.toBeNull()

    showIndicator(result.current.error)

    expect(screen.getByText(/Failed to fetch/)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(detailText()).toContain('Failed to fetch')
  })

  it('clears the video error on draft edit and model change', async () => {
    const reason = 'Reference 1 is missing. Relink or remove it.'

    mocks.createGeneration.mockRejectedValue(new ApiError({ status: 400, message: reason }))

    const { result } = renderHook(() => {
      return useGenerate({ canSubmit: true })
    })

    await act(async () => {
      await result.current.generate()
    })

    expect(result.current.error).not.toBeNull()

    act(() => {
      useGeneratorStore.getState().setPrompt('another prompt')
    })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
    })

    await act(async () => {
      await result.current.generate()
    })

    expect(result.current.error).not.toBeNull()

    act(() => {
      useGeneratorStore.getState().setPreset('seedance-2.5')
    })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
    })
  })
})

describe('image submit error feedback', () => {
  it('keeps the validation reason in the image toast and indicator with raw details', async () => {
    const reason = 'Reference 1 is missing. Relink or remove it.'

    mocks.createImage.mockRejectedValue(
      new ApiError({ status: 400, message: 'Invalid request', details: [reason] }),
    )

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    await act(async () => {
      await result.current.submit()
    })

    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining(reason))
    expect(result.current.error).not.toBeNull()

    showIndicator(result.current.error)

    expect(screen.getByText(reason)).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(detailText()).toContain(reason)
  })

  it('clears the image error on draft edit and model change', async () => {
    const reason = 'Reference 1 is missing. Relink or remove it.'

    mocks.createImage.mockRejectedValue(new ApiError({ status: 400, message: reason }))

    const { result } = renderHook(() => {
      return useImageSubmit({ canSubmit: true })
    })

    await act(async () => {
      await result.current.submit()
    })

    expect(result.current.error).not.toBeNull()

    act(() => {
      useImageGeneratorStore.getState().setPrompt('another prompt')
    })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
    })

    await act(async () => {
      await result.current.submit()
    })

    expect(result.current.error).not.toBeNull()

    act(() => {
      useImageGeneratorStore.getState().setPreset('seedream-5-0-flash')
    })

    await waitFor(() => {
      expect(result.current.error).toBeNull()
    })
  })
})
