// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, waitFor } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { EditStage } from '@/features/tools/mask/edit-stage'
import { getPlatform } from '@/lib/platform'

import { emitFileDrop, mockPlatform } from './helpers/platform-mock'

const mocks = vi.hoisted(() => {
  return {
    linkAbsPath: vi.fn(),
    toast: vi.fn(),
    toastError: vi.fn(),
    uploadFiles: vi.fn(),
  }
})

vi.mock('@/lib/platform', () => {
  return { getPlatform: vi.fn() }
})

vi.mock('@/lib/api/uploads', () => {
  return { linkAbsPath: mocks.linkAbsPath, uploadFiles: mocks.uploadFiles }
})

vi.mock('sonner', () => {
  return {
    toast: Object.assign(mocks.toast, {
      error: mocks.toastError,
      success: vi.fn(),
    }),
  }
})

class Observer {
  observe(): void {}

  unobserve(): void {}

  disconnect(): void {}
}

const UPLOAD: UploadItem = {
  id: 'upload-1',
  source: 'file',
  kind: 'image',
  mime: 'image/png',
  ext: 'png',
  originalName: 'ref.png',
  sizeBytes: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const png = new File(['png'], 'ref.png', { type: 'image/png' })
const text = new File(['txt'], 'notes.txt', { type: 'text/plain' })

interface RectParams {
  left: number
  top: number
  width: number
  height: number
}

function rectOf(params: RectParams): DOMRect {
  const { left, top, width, height } = params

  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => {
      return {}
    },
  }
}

interface RenderStageParams {
  findAreaAt?: (fractionX: number, fractionY: number) => string | null
  isFileDropEnabled?: boolean
}

function renderStage(params: RenderStageParams = {}) {
  const onDropRef = vi.fn()

  const findAreaAt = vi.fn(
    params.findAreaAt ??
      (() => {
        return null
      }),
  )

  render(
    <EditStage
      imageSrc="/img.png"
      resetKey="r1"
      width={100}
      height={100}
      brushRadius={16}
      brushHardness={0.85}
      hasAlpha={false}
      isBrushCursor={false}
      isPanMode={false}
      isFileDropEnabled={params.isFileDropEnabled ?? true}
      findAreaAt={findAreaAt}
      onDropRef={onDropRef}
    >
      {null}
    </EditStage>,
  )

  const stage = document.querySelector<HTMLElement>('[data-mask-stage]')
  const box = document.querySelector<HTMLElement>('[data-mask-image-box]')

  if (isNil(stage) || isNil(box)) {
    throw new Error('The mask stage did not render')
  }

  stage.getBoundingClientRect = () => {
    return rectOf({ left: 0, top: 0, width: 500, height: 500 })
  }

  box.getBoundingClientRect = () => {
    return rectOf({ left: 100, top: 100, width: 200, height: 200 })
  }

  return { box, findAreaAt, onDropRef, stage }
}

interface FireFileDropParams {
  stage: HTMLElement
  clientX: number
  clientY: number
  files: File[]
}

function fireFileDrop(params: FireFileDropParams): boolean {
  const { stage, clientX, clientY, files } = params
  const event = createEvent.drop(stage)

  Object.defineProperty(event, 'dataTransfer', {
    value: { files, types: ['Files'] },
  })

  Object.defineProperty(event, 'clientX', { value: clientX })
  Object.defineProperty(event, 'clientY', { value: clientY })

  fireEvent(stage, event)

  return event.defaultPrevented
}

async function flushDropSetup(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getPlatform).mockResolvedValue(mockPlatform)
  vi.stubGlobal('ResizeObserver', Observer)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('EditStage OS file drops', () => {
  it('uploads and places an HTML file drop at the drop position', async () => {
    mocks.uploadFiles.mockResolvedValue([UPLOAD])

    const { onDropRef, stage } = renderStage({
      findAreaAt: () => {
        return 'area-1'
      },
    })

    fireFileDrop({ stage, clientX: 200, clientY: 200, files: [png] })

    await waitFor(() => {
      expect(onDropRef).toHaveBeenCalledTimes(1)
    })

    expect(mocks.uploadFiles).toHaveBeenCalledWith([png])

    expect(onDropRef).toHaveBeenCalledWith({
      item: UPLOAD,
      fractionX: 0.5,
      fractionY: 0.5,
      areaId: 'area-1',
    })
  })

  it('links and places a desktop file drop at the drop position', async () => {
    mocks.linkAbsPath.mockResolvedValue(UPLOAD)

    const { onDropRef } = renderStage()

    await flushDropSetup()

    await act(async () => {
      emitFileDrop({ type: 'drop', x: 250, y: 200, paths: ['/tmp/ref.png'] })
    })

    await waitFor(() => {
      expect(onDropRef).toHaveBeenCalledTimes(1)
    })

    expect(mocks.linkAbsPath).toHaveBeenCalledWith('/tmp/ref.png')

    expect(onDropRef).toHaveBeenCalledWith({
      item: UPLOAD,
      fractionX: 0.75,
      fractionY: 0.5,
      areaId: null,
    })
  })

  it('rejects a non-image HTML drop with an unsupported message', async () => {
    const { onDropRef, stage } = renderStage()

    fireFileDrop({ stage, clientX: 200, clientY: 200, files: [text] })

    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith('Skipped 1 unsupported file')
    })

    expect(mocks.uploadFiles).not.toHaveBeenCalled()
    expect(onDropRef).not.toHaveBeenCalled()
  })

  it('rejects a non-image desktop drop with an unsupported message', async () => {
    const { onDropRef } = renderStage()

    await flushDropSetup()

    await act(async () => {
      emitFileDrop({ type: 'drop', x: 200, y: 200, paths: ['/tmp/notes.txt'] })
    })

    await waitFor(() => {
      expect(mocks.toast).toHaveBeenCalledWith('Skipped 1 unsupported file')
    })

    expect(mocks.linkAbsPath).not.toHaveBeenCalled()
    expect(onDropRef).not.toHaveBeenCalled()
  })

  it('ignores an HTML file drop when file drops are disabled', async () => {
    const { onDropRef, stage } = renderStage({ isFileDropEnabled: false })

    const isPrevented = fireFileDrop({ stage, clientX: 200, clientY: 200, files: [png] })

    await flushDropSetup()

    expect(isPrevented).toBe(false)
    expect(mocks.uploadFiles).not.toHaveBeenCalled()
    expect(onDropRef).not.toHaveBeenCalled()
  })
})
