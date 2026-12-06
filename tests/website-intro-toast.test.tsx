// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { WEBSITE_URL } from '@/features/updates/links'
import { WebsiteIntroToast } from '@/features/updates/WebsiteIntroToast'

const mocks = vi.hoisted(() => {
  return {
    data: { ready: true, demo: false } as { ready: boolean; demo: boolean } | undefined,
    info: vi.fn(),
    dismiss: vi.fn(),
    openExternal: vi.fn(async () => {}),
    toastError: vi.fn(),
  }
})

vi.mock('@/lib/api/health', () => {
  return { useServerHealth: () => ({ data: mocks.data }) }
})

vi.mock('sonner', () => {
  return { toast: { info: mocks.info, dismiss: mocks.dismiss } }
})

vi.mock('@/lib/platform', () => {
  return { platform: { openExternal: mocks.openExternal } }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

interface ToastOptions {
  action: { label: string; onClick: () => void }
  cancel: { label: string; onClick: () => void }
}

beforeEach(() => {
  localStorage.clear()
  mocks.data = { ready: true, demo: false }
  mocks.info.mockReset()
  mocks.dismiss.mockReset()
  mocks.openExternal.mockReset()
  mocks.openExternal.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('WebsiteIntroToast', () => {
  it('invites to a short tour with Show me and Not now', async () => {
    render(<WebsiteIntroToast />)

    await waitFor(() => {
      expect(mocks.info).toHaveBeenCalledTimes(1)
    })

    const [text, options] = mocks.info.mock.calls[0] as [string, ToastOptions]

    expect(text).toBe('New here? Take a short tour of the tools and what the app can do.')
    expect(options.action.label).toBe('Show me')
    expect(options.cancel.label).toBe('Not now')
  })

  it('opens the tour anchor from Show me', async () => {
    render(<WebsiteIntroToast />)

    await waitFor(() => {
      expect(mocks.info).toHaveBeenCalledTimes(1)
    })

    const [, options] = mocks.info.mock.calls[0] as [string, ToastOptions]

    options.action.onClick()

    expect(mocks.openExternal).toHaveBeenCalledWith(WEBSITE_URL)
  })

  it('dismisses without opening anything from Not now', async () => {
    render(<WebsiteIntroToast />)

    await waitFor(() => {
      expect(mocks.info).toHaveBeenCalledTimes(1)
    })

    const [, options] = mocks.info.mock.calls[0] as [string, ToastOptions]

    options.cancel.onClick()

    expect(mocks.dismiss).toHaveBeenCalledWith('website-intro')
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })
})
