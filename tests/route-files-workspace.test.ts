// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { routeFiles, routeUploads } from '@/features/media-input/route-files'
import { closeMediaPicker } from '@/features/media-picker/picker/store'
import { uploadFiles } from '@/lib/api/uploads'

import { upload, uploadsOf } from './helpers/validation-fixtures'

const toast = vi.hoisted(() => {
  return { skipped: vi.fn(), error: vi.fn() }
})

const { getEditStack } = vi.hoisted(() => {
  return { getEditStack: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: Object.assign(toast.skipped, { error: toast.error }) }
})

vi.mock('@/lib/api/uploads', () => {
  return { uploadFiles: vi.fn() }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack }
})

const png = new File(['png'], 'a.png', { type: 'image/png' })

beforeEach(() => {
  vi.clearAllMocks()
  closeMediaPicker()
  window.history.replaceState(null, '', '/')

  useGeneratorStore.setState({
    presetId: 'seedance-2.0',
    tab: 'references',
    references: [],
    frames: { start: null, end: null },
    uploadsById: {},
  })

  useImageGeneratorStore.setState({ references: [], uploadsById: {} })
  useImageToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
})

afterEach(() => {
  closeMediaPicker()
  window.history.replaceState(null, '', '/')
  useImageToolModeStore.getState().exit()
  useVideoToolModeStore.getState().exit()
})

describe('routeFiles by workspace', () => {
  it('adds a drop to the image draft in the image workspace', async () => {
    const first = upload('image-1', 'image')

    window.history.replaceState(null, '', '/?tab=image')
    vi.mocked(uploadFiles).mockResolvedValue([first])

    await routeFiles([png])

    expect(useImageGeneratorStore.getState().references).toContain(first.id)
    expect(useGeneratorStore.getState().references).toHaveLength(0)
  })

  it('keeps a video drop in the video draft', async () => {
    const first = upload('image-1', 'image')

    vi.mocked(uploadFiles).mockResolvedValue([first])

    await routeFiles([png])

    expect(useGeneratorStore.getState().references).toContain(first.id)
    expect(useImageGeneratorStore.getState().references).toHaveLength(0)
  })

  it('keeps the image reference cap and reports the skipped file', async () => {
    const existing = ['image-1', 'image-2', 'image-3'].map((id) => {
      return upload(id, 'image')
    })

    const added = upload('image-4', 'image')

    window.history.replaceState(null, '', '/?tab=image')

    useImageGeneratorStore.setState({
      presetId: 'gemini-2.5-flash-image',
      references: existing.map((item) => {
        return item.id
      }),
      uploadsById: uploadsOf(...existing),
    })

    vi.mocked(uploadFiles).mockResolvedValue([added])

    await routeFiles([png])

    expect(useImageGeneratorStore.getState().references).toHaveLength(3)
    expect(useImageGeneratorStore.getState().references).not.toContain(added.id)

    expect(toast.skipped).toHaveBeenCalledWith(
      'Skipped 1 file (This model takes up to 3 references.)',
    )
  })

  it('rejects a video file in the image workspace before upload', async () => {
    const mp4 = new File(['mp4'], 'a.mp4', { type: 'video/mp4' })

    window.history.replaceState(null, '', '/?tab=image')

    await routeFiles([mp4])

    expect(uploadFiles).not.toHaveBeenCalled()
    expect(toast.skipped).toHaveBeenCalledWith('Skipped 1 unsupported file')
  })

  it('rejects an image file while a video tool is active', async () => {
    useVideoToolModeStore.getState().enter('smooth_motion')

    await routeFiles([png])

    expect(uploadFiles).not.toHaveBeenCalled()
    expect(toast.skipped).toHaveBeenCalledWith('Skipped 1 unsupported file')
  })

  it('accepts a video the model reference filter leaves out while a video tool is active', async () => {
    const webm = new File(['webm'], 'a.webm', { type: 'video/webm' })
    const first = upload('video-1', 'video')

    useGeneratorStore.setState({ presetId: 'wan-3.0' })
    useVideoToolModeStore.getState().enter('smooth_motion')
    vi.mocked(uploadFiles).mockResolvedValue([first])

    await routeFiles([webm])

    expect(uploadFiles).toHaveBeenCalledWith([webm])
  })

  it('drops a late tool input once the tool left', async () => {
    const edits = Promise.withResolvers<{ coverId: string }>()

    const first = upload('image-1', 'image', {
      sourceRecordId: '11111111-1111-4111-8111-111111111111',
    })

    getEditStack.mockReturnValueOnce(edits.promise)
    useImageToolModeStore.getState().enter('upscale')

    window.history.replaceState(null, '', '/?tab=image')
    routeUploads([first])
    useImageToolModeStore.getState().exit()

    edits.resolve({ coverId: '22222222-2222-4222-8222-222222222222' })
    await edits.promise

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(useImageToolModeStore.getState().input).toBeNull()
  })
})

describe('routeUploads across tabs', () => {
  it('settles a pending drop in each tab at once', async () => {
    const imageEdits = Promise.withResolvers<{ coverId: string }>()
    const videoEdits = Promise.withResolvers<{ coverId: string }>()

    const image = upload('image-1', 'image', {
      sourceRecordId: '11111111-1111-4111-8111-111111111111',
    })

    const video = upload('video-1', 'video', {
      sourceRecordId: '33333333-3333-4333-8333-333333333333',
    })

    getEditStack.mockReturnValueOnce(imageEdits.promise).mockReturnValueOnce(videoEdits.promise)

    useImageToolModeStore.getState().enter('upscale')
    useVideoToolModeStore.getState().enter('smooth_motion')

    window.history.replaceState(null, '', '/?tab=image')
    routeUploads([image])

    window.history.replaceState(null, '', '/')
    routeUploads([video])

    imageEdits.resolve({ coverId: '22222222-2222-4222-8222-222222222222' })
    videoEdits.resolve({ coverId: '44444444-4444-4444-8444-444444444444' })

    await Promise.all([imageEdits.promise, videoEdits.promise])

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(useImageToolModeStore.getState().input?.recordId).toBe(
      '11111111-1111-4111-8111-111111111111',
    )

    expect(useVideoToolModeStore.getState().input?.recordId).toBe(
      '33333333-3333-4333-8333-333333333333',
    )
  })
})
