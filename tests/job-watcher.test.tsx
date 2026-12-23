// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { ImageRecord, ImageRecordStatus } from '../src/core/schemas/image-record'
import { STORAGE_KEYS } from '../src/lib/storage-keys'
import { storedRecord } from './helpers/stored-record'

const toast = vi.hoisted(() => {
  const summary = vi.fn()

  return Object.assign(summary, { success: vi.fn(), error: vi.fn() })
})

const notify = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('sonner', () => {
  return { toast }
})

vi.mock('@/lib/platform', () => {
  return {
    getPlatform: async () => {
      return { notify }
    },
  }
})

const { notifyFailure, useJobNotifications } =
  await import('@/features/history/status/use-job-notifications')

const VIDEO_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const IMAGE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

function video(status: GenerationRecord['status']): GenerationRecord {
  return storedRecord(VIDEO_ID, { status })
}

function image(status: ImageRecordStatus): ImageRecord {
  return {
    id: IMAGE_ID,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status,
    provider: 'openrouter',
    preset: { id: 'nano-banana-2', title: 'Nano Banana', slug: 'nano-banana-2' },
    input: {
      presetId: 'nano-banana-2',
      prompt: 'a cat',
      count: 1,
      aspectRatio: 'auto',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }
}

interface NotificationProps {
  records: GenerationRecord[]
  imageRecords: ImageRecord[]
  activeCount: number
  isLoading: boolean
}

function renderNotifications(initialProps: NotificationProps) {
  return renderHook(
    (props: NotificationProps) => {
      useJobNotifications(props)
    },
    { initialProps },
  )
}

beforeEach(() => {
  window.history.replaceState(null, '', '/?tab=image')
  window.localStorage.clear()
  document.title = 'Unplatform AI'
  toast.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
  notify.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('job notifications away from the video tab', () => {
  it('toasts and titles a video that finishes while the image tab is open', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    const { rerender } = renderNotifications({
      records: [video('in_progress')],
      imageRecords: [],
      activeCount: 1,
      isLoading: false,
    })

    expect(document.title).toBe('(1) Generating \u00b7 Unplatform AI')

    rerender({
      records: [video('completed')],
      imageRecords: [],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast.success).toHaveBeenCalledWith(
      'Seedance',
      expect.objectContaining({ description: 'A cat' }),
    )

    expect(notify).toHaveBeenCalledWith('Seedance', 'A cat')
    expect(document.title).toBe('Unplatform AI')
  })

  it('toasts an image that finishes during a watch', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')

    const { rerender } = renderNotifications({
      records: [],
      imageRecords: [image('saving')],
      activeCount: 1,
      isLoading: false,
    })

    rerender({
      records: [],
      imageRecords: [image('completed')],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast.success).toHaveBeenCalledWith(
      'Nano Banana',
      expect.objectContaining({ description: 'a cat' }),
    )

    expect(notify).toHaveBeenCalledWith('Nano Banana', 'a cat')
  })

  it('toasts an image that is cancelled during a watch', async () => {
    const { rerender } = renderNotifications({
      records: [],
      imageRecords: [image('saving')],
      activeCount: 1,
      isLoading: false,
    })

    rerender({
      records: [],
      imageRecords: [image('cancelled')],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast.error).toHaveBeenCalledWith(
      'Nano Banana',
      expect.objectContaining({ description: 'a cat' }),
    )
  })

  it('toasts an image that expires', () => {
    notifyFailure({ kind: 'image', status: 'expired', description: 'a cat' })

    expect(toast.error).toHaveBeenCalledWith('Image expired', { description: 'a cat' })
  })
})

function seedActiveIds(ids: string[]): void {
  window.localStorage.setItem(STORAGE_KEYS.activeGenerations, JSON.stringify(ids))
}

describe('job summary after a restart', () => {
  it('ignores a completed video that was edited after it finished', async () => {
    seedActiveIds(['some-other-generation'])

    renderNotifications({
      records: [
        storedRecord(VIDEO_ID, {
          status: 'completed',
          updatedAt: '2026-03-01T00:00:00.000Z',
        }),
      ],
      imageRecords: [],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast).not.toHaveBeenCalled()
  })

  it('reports a stored active id that is now ready', async () => {
    seedActiveIds([VIDEO_ID])

    renderNotifications({
      records: [video('completed')],
      imageRecords: [],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast).toHaveBeenCalledWith(expect.stringContaining('is ready'), expect.anything())
  })

  it('says downloading only while a download is running', async () => {
    seedActiveIds([VIDEO_ID])

    renderNotifications({
      records: [
        storedRecord(VIDEO_ID, {
          status: 'completed',
          download: { startedAt: '2026-01-02T00:00:00.000Z' },
        }),
      ],
      imageRecords: [],
      activeCount: 0,
      isLoading: false,
    })

    await act(async () => {})

    expect(toast).toHaveBeenCalledWith(expect.stringContaining('downloading'), expect.anything())
  })

  it('stores the active ids on pagehide', async () => {
    renderNotifications({
      records: [video('in_progress')],
      imageRecords: [],
      activeCount: 1,
      isLoading: false,
    })

    window.dispatchEvent(new Event('pagehide'))

    const stored = JSON.parse(
      window.localStorage.getItem(STORAGE_KEYS.activeGenerations) ?? '[]',
    ) as unknown

    expect(stored).toEqual([VIDEO_ID])
  })
})
