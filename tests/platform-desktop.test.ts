/* eslint-disable max-lines -- save dialog cases stay in one suite */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import { WEBSITE_URL } from '@/features/updates/links'
import { desktopPlatform } from '@/lib/platform/desktop'

import { messageOf } from '../src/core/errors'
import { record } from './helpers/history'

function noop(): void {}

const mocks = vi.hoisted(() => {
  return {
    createFolder: vi.fn(),
    exportBatch: vi.fn(),
    saveEditorExport: vi.fn(),
    exportImage: vi.fn(),
    exportImageBatch: vi.fn(),
    exportRecord: vi.fn(),
    invoke: vi.fn(),
    linkPaths: vi.fn(),
    onDragDropEvent: vi.fn(),
    openPath: vi.fn(),
    openUrl: vi.fn(),
    resolveResource: vi.fn(),
    toast: vi.fn(),
  }
})

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

vi.mock('@tauri-apps/api/core', () => {
  class Channel {
    onmessage: ((message: unknown) => void) | null = null
  }

  return { Channel, invoke: mocks.invoke }
})

vi.mock('@tauri-apps/api/webview', () => {
  return {
    getCurrentWebview: () => {
      return { onDragDropEvent: mocks.onDragDropEvent }
    },
  }
})

vi.mock('@tauri-apps/plugin-notification', () => {
  return { isPermissionGranted: vi.fn(), requestPermission: vi.fn(), sendNotification: vi.fn() }
})

vi.mock('@tauri-apps/api/path', () => {
  return { resolveResource: mocks.resolveResource }
})

vi.mock('sonner', () => {
  return { toast: { error: mocks.toast } }
})

vi.mock('@tauri-apps/plugin-opener', () => {
  return { openPath: mocks.openPath, openUrl: mocks.openUrl }
})

vi.mock('@/lib/api/folders', () => {
  return { createFolder: mocks.createFolder }
})

vi.mock('@/lib/platform/link-paths', () => {
  return { linkPaths: mocks.linkPaths }
})

vi.mock('@/lib/api/editor', () => {
  return { saveEditorExport: mocks.saveEditorExport }
})

vi.mock('@/lib/api/generations', () => {
  return { exportBatch: mocks.exportBatch, exportRecord: mocks.exportRecord }
})

vi.mock('@/lib/api/images', () => {
  return { exportImage: mocks.exportImage, exportImageBatch: mocks.exportImageBatch }
})

describe('desktop bundled links', () => {
  it('opens the license by resource name', async () => {
    const path = '/Applications/Unplatform AI.app/Contents/Resources/LICENSE'

    mocks.resolveResource.mockResolvedValue(path)
    mocks.openPath.mockResolvedValue(undefined)

    await desktopPlatform.openLicense()

    expect(mocks.resolveResource).toHaveBeenCalledWith('LICENSE')

    expect(mocks.openPath).toHaveBeenCalledWith(path)
  })

  it('shows friendly text and logs the raw failure when opening fails', async () => {
    const path = '/Applications/Unplatform AI.app/Contents/Resources/LICENSE'

    mocks.resolveResource.mockResolvedValue(path)
    mocks.openPath.mockRejectedValue(new Error(`no handler for ${path}`))
    mocks.invoke.mockResolvedValue(undefined)

    const error = await desktopPlatform.openLicense().catch((caught: unknown) => {
      return caught
    })

    expect(messageOf(error)).toBe('The app could not open that file.')

    expect(mocks.invoke).toHaveBeenCalledWith('log_client_error', {
      resource: 'LICENSE',
      message: `no handler for ${path}`,
    })

    const logged = mocks.invoke.mock.calls.find((call) => {
      return call[0] === 'log_client_error'
    })

    expect(String(logged?.[1].message)).toContain(path)
  })
})

describe('desktop external links', () => {
  it('opens the website in the system browser', async () => {
    mocks.openUrl.mockResolvedValue(undefined)

    await desktopPlatform.openExternal(WEBSITE_URL)

    expect(mocks.openUrl).toHaveBeenCalledWith(WEBSITE_URL)
  })
})

describe('desktop copyClipboard', () => {
  it('writes the files and png path through the native bridge', async () => {
    mocks.invoke.mockResolvedValue(undefined)

    await desktopPlatform.copyClipboard({
      surface: 'desktop',
      kind: 'image',
      files: ['/tmp/a.png'],
      pngPath: '/tmp/a.png',
    })

    expect(mocks.invoke).toHaveBeenCalledWith('clipboard_write', {
      files: ['/tmp/a.png'],
      pngPath: '/tmp/a.png',
    })
  })

  it('rejects a browser payload on the desktop surface', async () => {
    await expect(
      desktopPlatform.copyClipboard({ surface: 'browser', kind: 'image', pngUrl: '/api/x/png' }),
    ).rejects.toThrow('Copy is not supported here')
  })
})

describe('desktop third-party licenses', () => {
  it('opens the bundled licenses through the shell command', async () => {
    mocks.invoke.mockResolvedValue(undefined)

    await desktopPlatform.openThirdPartyLicenses()

    expect(mocks.invoke).toHaveBeenCalledWith('open_third_party_licenses', undefined)
  })
})

describe('desktop update install', () => {
  it('translates a rejected invoke and logs the raw reason', async () => {
    mocks.invoke.mockRejectedValue('signature verification failed')

    const error = await desktopPlatform
      .installUpdate(() => {})
      .catch((caught: unknown) => {
        return caught
      })

    expect(error).toBeInstanceOf(Error)

    expect(messageOf(error)).toBe(
      'The update could not be verified. Download it from the release page.',
    )

    const logged = mocks.invoke.mock.calls.find((call) => {
      return call[0] === 'log_client_error'
    })

    expect(logged?.[1].message).toBe('signature verification failed')
  })

  it('falls back to generic text for an unknown error', async () => {
    mocks.invoke.mockRejectedValue('UnknownError')

    const error = await desktopPlatform
      .installUpdate(() => {})
      .catch((caught: unknown) => {
        return caught
      })

    expect(messageOf(error)).toBe('The app could not complete that action.')
  })
})

describe('desktop app info', () => {
  it('reports an action that the build does not allow', async () => {
    mocks.invoke.mockRejectedValue('Command update_info not allowed by ACL')

    const error = await desktopPlatform.appInfo().catch((caught: unknown) => {
      return caught
    })

    expect(messageOf(error)).toBe('This action is not available in this build. Update the app.')
  })
})

describe('desktop batch export', () => {
  it('counts the files the route skipped', async () => {
    mocks.invoke.mockResolvedValue('/tmp/videos')

    mocks.exportBatch.mockResolvedValue({
      saved: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      skipped: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', reason: 'not_ready' }],
      duplicates: [],
    })

    const result = await desktopPlatform.saveVideos([
      record('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      record('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    ])

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_folder', { uses: 1 })
    expect(result).toEqual({ saved: 1, skipped: 1, duplicates: 0, folder: '/tmp/videos' })
  })

  it('stops when the folder dialog is canceled', async () => {
    mocks.invoke.mockResolvedValue(null)

    const result = await desktopPlatform.saveVideos([
      record('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    ])

    expect(result).toEqual({ saved: 0, skipped: 0, duplicates: 0 })
    expect(mocks.exportBatch).not.toHaveBeenCalled()
  })

  it('translates a forbidden export into short user text', async () => {
    mocks.invoke.mockResolvedValue('/tmp/videos')
    mocks.exportBatch.mockRejectedValue(new Error('Forbidden'))

    const error = await desktopPlatform
      .saveVideos([record('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')])
      .catch((caught: unknown) => {
        return caught
      })

    expect(messageOf(error)).toBe('The app cannot write to that location. Pick it again.')
  })

  it('reports the files saved before a later chunk fails', async () => {
    const records = Array.from({ length: HISTORY_BATCH_MAX + 1 }, () => {
      return record(crypto.randomUUID())
    })

    mocks.invoke.mockResolvedValue('/tmp/videos')

    mocks.exportBatch
      .mockResolvedValueOnce({
        saved: records.slice(0, HISTORY_BATCH_MAX).map((entry) => {
          return entry.id
        }),
        skipped: [],
        duplicates: [],
      })
      .mockRejectedValueOnce(new Error('Forbidden'))

    const error = await desktopPlatform.saveVideos(records).catch((caught: unknown) => {
      return caught
    })

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_folder', { uses: 2 })

    expect(messageOf(error)).toBe(
      'Saved 200 of 201 files before the error. The app cannot write to that location. Pick it again.',
    )

    const logged = mocks.invoke.mock.calls.find((call) => {
      return call[0] === 'log_client_error'
    })

    expect(logged?.[1].message).toBe('Forbidden')
  })
})

describe('desktop timeline export', () => {
  const ref = { jobId: 'job-1', name: 'Trip: day 1/2', ext: 'gif' }

  it('asks for a place with a safe name and copies the file there', async () => {
    mocks.invoke.mockResolvedValue('/tmp/trip.gif')

    expect(await desktopPlatform.saveTimelineExport(ref)).toBe(true)

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_path', {
      defaultName: 'Trip day 1 2.gif',
      extension: 'gif',
    })

    expect(mocks.saveEditorExport).toHaveBeenCalledWith('job-1', '/tmp/trip.gif')
  })

  it('writes nothing when the dialog is canceled', async () => {
    mocks.invoke.mockResolvedValue(null)

    expect(await desktopPlatform.saveTimelineExport(ref)).toBe(false)
    expect(mocks.saveEditorExport).not.toHaveBeenCalled()
  })
})

describe('desktop batch duplicates', () => {
  it('sums the duplicates across chunks', async () => {
    const records = Array.from({ length: HISTORY_BATCH_MAX + 1 }, () => {
      return record(crypto.randomUUID())
    })

    mocks.invoke.mockResolvedValue('/tmp/videos')

    mocks.exportBatch
      .mockResolvedValueOnce({
        saved: [records[0]?.id ?? ''],
        skipped: [],
        duplicates: [
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        ],
      })
      .mockResolvedValueOnce({
        saved: [],
        skipped: [],
        duplicates: ['cccccccc-cccc-4ccc-8ccc-cccccccccccc'],
      })

    const result = await desktopPlatform.saveVideos(records)

    expect(result).toEqual({ saved: 1, skipped: 0, duplicates: 3, folder: '/tmp/videos' })
  })

  it('reports the duplicates saved before a later chunk fails', async () => {
    const records = Array.from({ length: HISTORY_BATCH_MAX + 1 }, () => {
      return record(crypto.randomUUID())
    })

    mocks.invoke.mockResolvedValue('/tmp/videos')

    mocks.exportBatch
      .mockResolvedValueOnce({
        saved: [records[0]?.id ?? ''],
        skipped: [],
        duplicates: [
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        ],
      })
      .mockRejectedValueOnce(new Error('Forbidden'))

    const error = await desktopPlatform.saveVideos(records).catch((caught: unknown) => {
      return caught
    })

    expect(messageOf(error)).toBe(
      'Saved 1 of 201 files (2 already in the folder) before the error. The app cannot write to that location. Pick it again.',
    )
  })
})

describe('desktop single export', () => {
  it('translates a missing video into short user text', async () => {
    mocks.invoke.mockResolvedValue('/tmp/video.mp4')
    mocks.exportRecord.mockRejectedValue(new Error('Video not found'))

    const error = await desktopPlatform
      .saveVideo(record('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))
      .catch((caught: unknown) => {
        return caught
      })

    expect(messageOf(error)).toBe('The file is no longer on disk.')
  })
})

describe('desktop image export', () => {
  it('counts the images the route skipped', async () => {
    mocks.invoke.mockResolvedValue('/tmp/images')

    mocks.exportImageBatch.mockResolvedValue({
      saved: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
      skipped: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', reason: 'not_ready' }],
      duplicates: [],
    })

    const result = await desktopPlatform.saveImages([
      {
        recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        file: 'a.png',
        name: 'wan-3-0',
      },
      {
        recordId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        outputId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        file: 'b.png',
        name: 'wan-3-1',
      },
    ])

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_folder', { uses: 1 })

    expect(mocks.exportImageBatch).toHaveBeenCalledWith({
      outputs: [
        {
          recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        },
        {
          recordId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          outputId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        },
      ],
      dir: '/tmp/images',
    })

    expect(result).toEqual({ saved: 1, skipped: 1, duplicates: 0, folder: '/tmp/images' })
  })
})

describe('desktop single image export', () => {
  it('opens the save dialog with the model name and real extension', async () => {
    mocks.invoke.mockResolvedValue('/tmp/wan-3-0.png')
    mocks.exportImage.mockResolvedValue({ path: '/tmp/wan-3-0.png' })

    const result = await desktopPlatform.saveImages([
      {
        recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        file: 'a.png',
        name: 'wan-3-0',
      },
    ])

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_path', {
      defaultName: 'wan-3-0.png',
      extension: 'png',
    })

    expect(mocks.exportImage).toHaveBeenCalledWith({
      recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      path: '/tmp/wan-3-0.png',
    })

    expect(result).toEqual({ saved: 1, skipped: 0, duplicates: 0 })
  })

  it('does nothing when the save dialog is canceled', async () => {
    mocks.invoke.mockResolvedValue(null)

    const result = await desktopPlatform.saveImages([
      {
        recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        file: 'a.png',
        name: 'wan-3-0',
      },
    ])

    expect(result).toEqual({ saved: 0, skipped: 0, duplicates: 0 })
    expect(mocks.exportImage).not.toHaveBeenCalled()
  })

  it('passes a jpg extension unchanged', async () => {
    mocks.invoke.mockResolvedValue('/tmp/wan-3-0.jpg')
    mocks.exportImage.mockResolvedValue({ path: '/tmp/wan-3-0.jpg' })

    await desktopPlatform.saveImages([
      {
        recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        file: 'a.jpg',
        name: 'wan-3-0',
      },
    ])

    expect(mocks.invoke).toHaveBeenCalledWith('choose_export_path', {
      defaultName: 'wan-3-0.jpg',
      extension: 'jpg',
    })
  })
})

describe('desktop media picker', () => {
  it('opens the media file dialog in the shell and links the chosen paths', async () => {
    const paths = ['/tmp/photo.png']

    mocks.invoke.mockResolvedValue(paths)
    mocks.linkPaths.mockResolvedValue([])

    const items = await desktopPlatform.chooseFiles({ kinds: ['image'], multiple: true })

    expect(mocks.invoke).toHaveBeenCalledWith('choose_media_files', {
      extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
      multiple: true,
    })

    expect(mocks.linkPaths).toHaveBeenCalledWith(paths)
    expect(items).toEqual([])
  })

  it('returns no uploads when the media dialog is canceled', async () => {
    mocks.invoke.mockResolvedValue(null)

    const items = await desktopPlatform.chooseFiles({ kinds: ['image'], multiple: false })

    expect(mocks.invoke).toHaveBeenCalledWith('choose_media_files', {
      extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
      multiple: false,
    })

    expect(items).toEqual([])
    expect(mocks.linkPaths).not.toHaveBeenCalled()
  })

  it('opens the folder dialog in the shell and connects the chosen folder', async () => {
    const folder = {
      id: 'folder-1',
      name: 'photos',
      path: '/tmp/photos',
      addedAt: '2026-01-01T00:00:00.000Z',
    }

    mocks.invoke.mockResolvedValue('/tmp/photos')
    mocks.createFolder.mockResolvedValue(folder)

    await expect(desktopPlatform.chooseFolder()).resolves.toEqual(folder)

    expect(mocks.invoke).toHaveBeenCalledWith('choose_media_folder', undefined)
    expect(mocks.createFolder).toHaveBeenCalledWith('/tmp/photos')
  })

  it('does not connect a folder when the folder dialog is canceled', async () => {
    mocks.invoke.mockResolvedValue(null)

    await expect(desktopPlatform.chooseFolder()).resolves.toBeNull()
    expect(mocks.createFolder).not.toHaveBeenCalled()
  })
})

describe('desktop window drops', () => {
  it('claims the dropped paths from the shell instead of the event paths', async () => {
    const dropHandlers: Array<(event: unknown) => void> = []

    mocks.onDragDropEvent.mockImplementation((callback: (event: unknown) => void) => {
      dropHandlers.push(callback)

      return Promise.resolve(noop)
    })

    const order: string[] = []

    const handler = vi.fn((event: { type: string }) => {
      order.push(`handler:${event.type}`)
    })

    vi.stubGlobal('window', { devicePixelRatio: 1 })

    await desktopPlatform.onFileDrop(handler)

    mocks.invoke.mockImplementation((command: string) => {
      order.push(`invoke:${command}`)

      return Promise.resolve(['/tmp/claimed.png'])
    })

    dropHandlers[0]?.({
      payload: { type: 'drop', paths: ['/tmp/event.png'], position: { x: 100, y: 200 } },
    })

    await vi.waitFor(() => {
      expect(handler).toHaveBeenCalledWith({
        type: 'drop',
        x: 100,
        y: 200,
        paths: ['/tmp/claimed.png'],
      })
    })

    expect(order).toEqual(['handler:leave', 'invoke:claim_dropped_paths', 'handler:drop'])
    expect(mocks.invoke).toHaveBeenCalledWith('claim_dropped_paths', undefined)
  })

  it('ends drag state first and toasts a plain message when claiming fails', async () => {
    const dropHandlers: Array<(event: unknown) => void> = []

    mocks.onDragDropEvent.mockImplementation((callback: (event: unknown) => void) => {
      dropHandlers.push(callback)

      return Promise.resolve(noop)
    })

    const handler = vi.fn()

    vi.stubGlobal('window', { devicePixelRatio: 1 })

    await desktopPlatform.onFileDrop(handler)

    mocks.invoke.mockImplementation((command: string) => {
      if (command === 'claim_dropped_paths') {
        return Promise.reject(new Error('disk claim exploded'))
      }

      return Promise.resolve(undefined)
    })

    dropHandlers[0]?.({
      payload: { type: 'drop', paths: ['/tmp/event.png'], position: { x: 100, y: 200 } },
    })

    await vi.waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith("Couldn't add the dropped files. Try again.")
    })

    expect(handler.mock.calls[0]).toEqual([{ type: 'leave' }])

    expect(
      handler.mock.calls.every((call) => {
        return (call[0] as { type: string }).type !== 'drop'
      }),
    ).toBe(true)

    expect(mocks.invoke).toHaveBeenCalledWith('log_client_error', {
      resource: 'claim_dropped_paths',
      message: 'disk claim exploded',
    })
  })
})
