import { describe, expect, it } from 'vitest'

import {
  buildClipboardPayload,
  clipboardMenuItem,
  type ClipboardPrepared,
  clipboardSuccessMessage,
  type ClipboardSupport,
} from '../src/core/clipboard'

const MAC_SUPPORT: ClipboardSupport = {
  surface: 'desktop',
  os: 'macos',
  canCopyImage: true,
  canCopyFile: true,
}

const WINDOWS_SUPPORT: ClipboardSupport = {
  surface: 'desktop',
  os: 'windows',
  canCopyImage: true,
  canCopyFile: true,
}

const LINUX_SUPPORT: ClipboardSupport = {
  surface: 'desktop',
  os: 'linux',
  canCopyImage: true,
  canCopyFile: true,
}

const LINUX_FALLBACK_SUPPORT: ClipboardSupport = {
  surface: 'desktop',
  os: 'linux',
  canCopyImage: true,
  canCopyFile: false,
}

const BROWSER_SUPPORT: ClipboardSupport = {
  surface: 'browser',
  os: 'macos',
  canCopyImage: true,
  canCopyFile: false,
}

const IMAGE_PREPARED: ClipboardPrepared = {
  kind: 'image',
  name: 'gpt-image-2-5-sunburst.png',
  filePath: '/storage/tmp/clipboard-1/gpt-image-2-5-sunburst.png',
  pngPath: '/storage/tmp/clipboard-1/image.png',
  pngUrl: '/api/clipboard/11111111-1111-4111-8111-111111111111/png',
}

const BROWSER_IMAGE_PREPARED: ClipboardPrepared = {
  ...IMAGE_PREPARED,
  filePath: null,
}

const VIDEO_PREPARED: ClipboardPrepared = {
  kind: 'video',
  name: 'gpt-image-2-5-sunburst.mp4',
  filePath: '/storage/tmp/clipboard-1/gpt-image-2-5-sunburst.mp4',
  pngPath: null,
  pngUrl: null,
}

describe('clipboard menu entry', () => {
  it('labels Copy with the mac shortcut on completed desktop images', () => {
    expect(clipboardMenuItem({ kind: 'image', isCompleted: true, support: MAC_SUPPORT })).toEqual({
      label: 'Copy',
      shortcut: 'Cmd+C',
    })
  })

  it('uses Ctrl+C on Windows and Linux', () => {
    expect(
      clipboardMenuItem({ kind: 'image', isCompleted: true, support: WINDOWS_SUPPORT }),
    ).toEqual({ label: 'Copy', shortcut: 'Ctrl+C' })

    expect(clipboardMenuItem({ kind: 'video', isCompleted: true, support: LINUX_SUPPORT })).toEqual(
      { label: 'Copy', shortcut: 'Ctrl+C' },
    )
  })

  it('shows Copy for completed desktop videos', () => {
    expect(clipboardMenuItem({ kind: 'video', isCompleted: true, support: MAC_SUPPORT })).toEqual({
      label: 'Copy',
      shortcut: 'Cmd+C',
    })
  })

  it('shows Copy for browser images and hides it for browser videos', () => {
    expect(
      clipboardMenuItem({ kind: 'image', isCompleted: true, support: BROWSER_SUPPORT }),
    ).toEqual({ label: 'Copy', shortcut: 'Cmd+C' })

    expect(
      clipboardMenuItem({ kind: 'video', isCompleted: true, support: BROWSER_SUPPORT }),
    ).toBeNull()
  })

  it('uses the image-only fallback label on Linux without file clipboard support', () => {
    expect(
      clipboardMenuItem({
        kind: 'image',
        isCompleted: true,
        support: LINUX_FALLBACK_SUPPORT,
      }),
    ).toEqual({ label: 'Copy image', shortcut: 'Ctrl+C' })

    expect(
      clipboardMenuItem({
        kind: 'video',
        isCompleted: true,
        support: LINUX_FALLBACK_SUPPORT,
      }),
    ).toBeNull()
  })

  it('hides Copy for pending and failed records', () => {
    expect(
      clipboardMenuItem({ kind: 'image', isCompleted: false, support: MAC_SUPPORT }),
    ).toBeNull()

    expect(
      clipboardMenuItem({ kind: 'video', isCompleted: false, support: MAC_SUPPORT }),
    ).toBeNull()
  })
})

describe('clipboard payload', () => {
  it('sends PNG data and the file path for desktop images', () => {
    expect(buildClipboardPayload({ prepared: IMAGE_PREPARED, support: MAC_SUPPORT })).toEqual({
      surface: 'desktop',
      kind: 'image',
      files: [IMAGE_PREPARED.filePath],
      pngPath: IMAGE_PREPARED.pngPath,
    })
  })

  it('sends only the file path for desktop videos', () => {
    expect(buildClipboardPayload({ prepared: VIDEO_PREPARED, support: MAC_SUPPORT })).toEqual({
      surface: 'desktop',
      kind: 'video',
      files: [VIDEO_PREPARED.filePath],
      pngPath: null,
    })
  })

  it('sends PNG only on Linux without file clipboard support', () => {
    const prepared: ClipboardPrepared = { ...IMAGE_PREPARED, filePath: null }

    expect(buildClipboardPayload({ prepared, support: LINUX_FALLBACK_SUPPORT })).toEqual({
      surface: 'desktop',
      kind: 'image',
      files: [],
      pngPath: IMAGE_PREPARED.pngPath,
    })

    expect(
      buildClipboardPayload({ prepared: VIDEO_PREPARED, support: LINUX_FALLBACK_SUPPORT }),
    ).toBeNull()
  })

  it('sends only the PNG URL in the browser and refuses videos', () => {
    expect(
      buildClipboardPayload({ prepared: BROWSER_IMAGE_PREPARED, support: BROWSER_SUPPORT }),
    ).toEqual({
      surface: 'browser',
      kind: 'image',
      pngUrl: IMAGE_PREPARED.pngUrl,
    })

    expect(buildClipboardPayload({ prepared: VIDEO_PREPARED, support: BROWSER_SUPPORT })).toBeNull()
  })

  it('returns null when the prepared paths are incomplete', () => {
    expect(
      buildClipboardPayload({
        prepared: { ...IMAGE_PREPARED, pngPath: null },
        support: MAC_SUPPORT,
      }),
    ).toBeNull()

    expect(
      buildClipboardPayload({
        prepared: { ...IMAGE_PREPARED, filePath: null },
        support: MAC_SUPPORT,
      }),
    ).toBeNull()

    expect(
      buildClipboardPayload({
        prepared: { ...BROWSER_IMAGE_PREPARED, pngUrl: null },
        support: BROWSER_SUPPORT,
      }),
    ).toBeNull()
  })
})

describe('clipboard success text', () => {
  it('distinguishes images from video files', () => {
    expect(clipboardSuccessMessage('image')).toBe('Copied')
    expect(clipboardSuccessMessage('video')).toBe('Copied file')
  })
})
