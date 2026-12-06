import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GenerationRecord } from '@/core/schemas/generation-record'

const confirmAction = vi.hoisted(() => {
  return vi.fn()
})

const cancelGenerationRequest = vi.hoisted(() => {
  return vi.fn()
})

const refreshHistoryFeeds = vi.hoisted(() => {
  return vi.fn()
})

const toast = vi.hoisted(() => {
  return { success: vi.fn(), error: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction }
})

vi.mock('@/lib/api/generations', () => {
  return { cancelGenerationRequest, revealGeneration: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds }
})

vi.mock('sonner', () => {
  return { toast }
})

const record = { id: 'r1' } as GenerationRecord

beforeEach(() => {
  confirmAction.mockReset()
  cancelGenerationRequest.mockReset()
  refreshHistoryFeeds.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
})

describe('stopInComfyUI', () => {
  it('asks before stopping and does nothing when declined', async () => {
    confirmAction.mockResolvedValue(false)

    const { stopInComfyUI } = await import('@/features/history/actions/record-menu-actions')

    await stopInComfyUI(record)

    expect(confirmAction).toHaveBeenCalledTimes(1)
    expect(cancelGenerationRequest).not.toHaveBeenCalled()
  })

  it('stops and says the provider may still charge when confirmed', async () => {
    confirmAction.mockResolvedValue(true)
    cancelGenerationRequest.mockResolvedValue(undefined)
    refreshHistoryFeeds.mockResolvedValue(undefined)

    const { stopInComfyUI } = await import('@/features/history/actions/record-menu-actions')

    await stopInComfyUI(record)

    expect(confirmAction).toHaveBeenCalledTimes(1)
    expect(cancelGenerationRequest).toHaveBeenCalledWith('r1')
    expect(toast.success).toHaveBeenCalledWith('Stopped here, may still be charged')
  })
})
