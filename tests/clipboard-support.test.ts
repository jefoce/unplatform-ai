// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { clipboardSupport } from '@/lib/platform/clipboard-support'

class FakeClipboardItem {}

function stubBrowser(params: {
  userAgent?: string
  clipboard?: unknown
  hasClipboardItem?: boolean
}) {
  vi.stubGlobal('navigator', {
    userAgent: params.userAgent ?? 'Mozilla/5.0',
    clipboard: params.clipboard,
  })

  vi.stubGlobal('ClipboardItem', params.hasClipboardItem === true ? FakeClipboardItem : undefined)
}

function setDesktop(): void {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true })
}

afterEach(() => {
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__')
  vi.unstubAllGlobals()
})

describe('clipboard OS detection', () => {
  it('maps user agents to the clipboard OS', () => {
    const cases = [
      ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'macos'],
      ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'windows'],
      ['Mozilla/5.0 (X11; Linux x86_64)', 'linux'],
      ['Mozilla/5.0 (FreeBSD; amd64)', 'other'],
    ] as const

    for (const [userAgent, os] of cases) {
      stubBrowser({ userAgent, clipboard: { write: vi.fn() }, hasClipboardItem: true })

      expect(clipboardSupport().os).toBe(os)
    }
  })

  it('falls back to other when navigator is missing', () => {
    vi.stubGlobal('navigator', undefined)
    vi.stubGlobal('ClipboardItem', undefined)

    expect(clipboardSupport()).toMatchObject({
      surface: 'browser',
      os: 'other',
      canCopyImage: false,
      canCopyFile: false,
    })
  })
})

describe('clipboard browser support', () => {
  it('disables image copy when the clipboard write API is missing', () => {
    stubBrowser({ clipboard: undefined, hasClipboardItem: true })

    expect(clipboardSupport()).toMatchObject({ surface: 'browser', canCopyImage: false })
  })

  it('disables image copy when clipboard write is not a function', () => {
    stubBrowser({ clipboard: {}, hasClipboardItem: true })

    expect(clipboardSupport()).toMatchObject({ surface: 'browser', canCopyImage: false })
  })

  it('disables image copy when ClipboardItem is missing', () => {
    stubBrowser({ clipboard: { write: vi.fn() }, hasClipboardItem: false })

    expect(clipboardSupport()).toMatchObject({ surface: 'browser', canCopyImage: false })
  })

  it('enables image copy when clipboard write and ClipboardItem exist', () => {
    stubBrowser({ clipboard: { write: vi.fn() }, hasClipboardItem: true })

    expect(clipboardSupport()).toMatchObject({
      surface: 'browser',
      canCopyImage: true,
      canCopyFile: false,
    })
  })
})

describe('clipboard desktop support', () => {
  it('keeps native desktop image and file copy without browser APIs', () => {
    setDesktop()
    vi.stubGlobal('navigator', undefined)
    vi.stubGlobal('ClipboardItem', undefined)

    expect(clipboardSupport()).toEqual({
      surface: 'desktop',
      os: 'other',
      canCopyImage: true,
      canCopyFile: true,
    })
  })
})
