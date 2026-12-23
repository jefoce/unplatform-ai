import { beforeEach, describe, expect, it, vi } from 'vitest'

const prepareClipboardCopy = vi.hoisted(() => {
  return vi.fn()
})

const copyClipboard = vi.hoisted(() => {
  return vi.fn()
})

const clipboardSupport = vi.hoisted(() => {
  return vi.fn()
})

const toastSuccess = vi.hoisted(() => {
  return vi.fn()
})

const toastError = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/lib/api/clipboard', () => {
  return { prepareClipboardCopy }
})

vi.mock('@/lib/platform', () => {
  return { platform: { copyClipboard } }
})

vi.mock('@/lib/platform/clipboard-support', () => {
  return { clipboardSupport }
})

vi.mock('sonner', () => {
  return { toast: { success: toastSuccess, error: toastError } }
})

const { copyMediaToClipboard } = await import('../src/lib/clipboard')

const RECORD_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const OUTPUT_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'

const DESKTOP_MAC = {
  surface: 'desktop' as const,
  os: 'macos' as const,
  canCopyImage: true,
  canCopyFile: true,
}

const IMAGE_PREPARED = {
  kind: 'image' as const,
  name: 'gpt-image-2-5-sunburst.png',
  filePath: '/storage/tmp/clipboard-1/gpt-image-2-5-sunburst.png',
  pngPath: '/storage/tmp/clipboard-1/image.png',
  pngUrl: null,
}

const VIDEO_PREPARED = {
  kind: 'video' as const,
  name: 'gpt-image-2-5-sunburst.mp4',
  filePath: '/storage/tmp/clipboard-1/gpt-image-2-5-sunburst.mp4',
  pngPath: null,
  pngUrl: null,
}

beforeEach(() => {
  prepareClipboardCopy.mockReset()
  copyClipboard.mockReset()
  clipboardSupport.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
  clipboardSupport.mockReturnValue(DESKTOP_MAC)
  copyClipboard.mockResolvedValue(undefined)
})

describe('copyMediaToClipboard', () => {
  it('copies an image and toasts Copied', async () => {
    prepareClipboardCopy.mockResolvedValue(IMAGE_PREPARED)

    await copyMediaToClipboard({
      kind: 'image',
      recordId: RECORD_ID,
      outputId: OUTPUT_ID,
      versionId: null,
      onDownload: vi.fn(),
    })

    expect(prepareClipboardCopy).toHaveBeenCalledWith({
      kind: 'image',
      recordId: RECORD_ID,
      outputId: OUTPUT_ID,
      versionId: null,
      hasFileReference: true,
    })

    expect(copyClipboard).toHaveBeenCalledWith({
      surface: 'desktop',
      kind: 'image',
      files: [IMAGE_PREPARED.filePath],
      pngPath: IMAGE_PREPARED.pngPath,
    })

    expect(toastSuccess).toHaveBeenCalledWith('Copied')
    expect(toastError).not.toHaveBeenCalled()
  })

  it('toasts Copied file for a video', async () => {
    prepareClipboardCopy.mockResolvedValue(VIDEO_PREPARED)

    await copyMediaToClipboard({
      kind: 'video',
      recordId: RECORD_ID,
      outputId: null,
      versionId: null,
      onDownload: vi.fn(),
    })

    expect(copyClipboard).toHaveBeenCalledWith({
      surface: 'desktop',
      kind: 'video',
      files: [VIDEO_PREPARED.filePath],
      pngPath: null,
    })

    expect(toastSuccess).toHaveBeenCalledWith('Copied file')
    expect(toastError).not.toHaveBeenCalled()
  })
})

describe('copyMediaToClipboard errors', () => {
  it('shows the reason and a Download action when the source is missing', async () => {
    prepareClipboardCopy.mockRejectedValue(new Error('Video file not found'))
    const onDownload = vi.fn()

    await copyMediaToClipboard({
      kind: 'video',
      recordId: RECORD_ID,
      outputId: null,
      versionId: null,
      onDownload,
    })

    expect(toastSuccess).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledTimes(1)

    const [message, options] = toastError.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ]

    expect(message).toBe('Video file not found')
    expect(options.action.label).toBe('Download')

    options.action.onClick()

    expect(onDownload).toHaveBeenCalledTimes(1)
  })

  it('shows the reason and a Download action when the native clipboard fails', async () => {
    prepareClipboardCopy.mockResolvedValue(IMAGE_PREPARED)
    copyClipboard.mockRejectedValue(new Error('Clipboard is busy'))
    const onDownload = vi.fn()

    await copyMediaToClipboard({
      kind: 'image',
      recordId: RECORD_ID,
      outputId: OUTPUT_ID,
      versionId: null,
      onDownload,
    })

    expect(toastSuccess).not.toHaveBeenCalled()

    expect(toastError).toHaveBeenCalledWith(
      'Clipboard is busy',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Download' }),
      }),
    )
  })
})
