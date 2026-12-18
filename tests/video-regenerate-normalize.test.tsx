// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { regenerateItem } from '@/features/history/actions/regenerate-actions'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'

import { itemOf, record } from './helpers/history'

const mocks = vi.hoisted(() => {
  return { createGeneration: vi.fn() }
})

vi.mock('@/lib/api/generations', () => {
  return { createGeneration: mocks.createGeneration, fetchUploadsByIds: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: vi.fn(async () => {}) }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }
})

beforeEach(() => {
  resetReuseSwaps()
  mocks.createGeneration.mockReset()
  mocks.createGeneration.mockResolvedValue({ id: 'new-generation' })
  vi.mocked(toast.info).mockReset()
})

describe('regenerateItem video normalization notes', () => {
  it('shows notes for removed frames and seed and submits normalized values', async () => {
    const base = record('video-regenerate')

    const input = {
      ...base.input,
      presetId: 'flux-3-1-video',
      tab: 'frames' as const,
      frames: { start: 'start', end: 'end' },
      seed: 42,
    }

    await regenerateItem(itemOf({ ...base, input }))

    expect(mocks.createGeneration).toHaveBeenCalledWith(
      expect.objectContaining({ frames: { start: 'start', end: null }, seed: null }),
      expect.any(String),
    )

    const message = String(vi.mocked(toast.info).mock.calls.at(-1)?.[0] ?? '')

    expect(message).toContain('Seed removed')
    expect(message).toContain('End frame not supported by FLUX 3.1 Video')
  })
})
