// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AttachedTo } from '@/core/schemas/image-record'
import { useMaskRunStore } from '@/features/image-generator/mask-runs'
import { useMaskRunWatch } from '@/features/image-generator/use-mask-run-watch'
import { ApiError } from '@/lib/fetcher'

import { imageRecord } from './helpers/image-record'

const mocks = vi.hoisted(() => {
  return {
    getImage: vi.fn(),
    refreshImages: vi.fn(async () => {}),
    refreshCredits: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/api/images', () => {
  return { getImage: mocks.getImage }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: mocks.refreshImages }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: mocks.refreshCredits }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const ATTACHED: AttachedTo = { recordId: 'source-record', versionId: 'base-version' }
const DELETED_ID = '11111111-1111-4111-8111-111111111111'
const FINISHED_ID = '22222222-2222-4222-8222-222222222222'

function runOf(id: string) {
  return { id, attachedTo: ATTACHED }
}

beforeEach(() => {
  useMaskRunStore.setState({ runs: [] })
  mocks.getImage.mockReset()
  mocks.refreshImages.mockClear()
})

afterEach(cleanup)

describe('mask run watch', () => {
  it('keeps polling the other runs after a deleted run answers 404', async () => {
    useMaskRunStore.getState().add(runOf(DELETED_ID))
    useMaskRunStore.getState().add(runOf(FINISHED_ID))

    mocks.getImage.mockImplementation((id: string) => {
      if (id === DELETED_ID) {
        return Promise.reject(new ApiError({ status: 404, message: 'Image not found' }))
      }

      return Promise.resolve(imageRecord({ id: FINISHED_ID, status: 'completed' }))
    })

    renderHook(() => {
      useMaskRunWatch()
    })

    await vi.waitFor(() => {
      expect(useMaskRunStore.getState().runs).toEqual([])
    })

    expect(mocks.refreshImages).toHaveBeenCalled()
  })
})
