import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resetReuseSwaps, showReuseSwap } from '@/features/history/actions/reuse-swap'

vi.mock('sonner', () => {
  return { toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }
})

interface InfoOptions {
  action: { label: string; onClick: () => void }
}

function lastInfoOptions(): InfoOptions {
  const call = vi.mocked(toast.info).mock.calls.at(-1)
  const options = call?.[1]

  if (options === undefined) {
    throw new Error('No info toast shown')
  }

  return options as InfoOptions
}

beforeEach(() => {
  vi.clearAllMocks()
  resetReuseSwaps()
})

describe('showReuseSwap', () => {
  it('restores the previous model from Undo', () => {
    const onUndo = vi.fn()

    showReuseSwap({ draftKey: 'image', message: 'Switched to the newer model.', onUndo })

    expect(toast.info).toHaveBeenCalledTimes(1)

    const options = lastInfoOptions()

    expect(options.action.label).toBe('Undo')
    options.action.onClick()

    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('does not come back for the same draft', () => {
    showReuseSwap({ draftKey: 'image', message: 'First.', onUndo: vi.fn() })
    showReuseSwap({ draftKey: 'image', message: 'Second.', onUndo: vi.fn() })

    expect(toast.info).toHaveBeenCalledTimes(1)
  })

  it('shows again for another draft', () => {
    showReuseSwap({ draftKey: 'image', message: 'Image.', onUndo: vi.fn() })
    showReuseSwap({ draftKey: 'video', message: 'Video.', onUndo: vi.fn() })

    expect(toast.info).toHaveBeenCalledTimes(2)
  })
})
