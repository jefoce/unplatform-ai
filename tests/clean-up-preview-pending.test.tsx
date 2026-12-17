// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ApiError } from '@/lib/fetcher'

import {
  downloadStub,
  MISSING_BODY,
  PREVIEW,
  renderPreview,
  sleep,
} from './helpers/clean-up-preview-fixture'

const mocks = vi.hoisted(() => {
  return {
    encodeMask: vi.fn(),
    uploadMaskPng: vi.fn(),
    deleteMaskFiles: vi.fn(),
    previewCleanUp: vi.fn(),
  }
})

vi.mock('@/features/tools/mask/mask-encode', () => {
  return { encodeMask: mocks.encodeMask }
})

vi.mock('@/lib/api/masks', () => {
  return {
    uploadMaskPng: mocks.uploadMaskPng,
    deleteMaskFiles: mocks.deleteMaskFiles,
  }
})

vi.mock('@/lib/api/tools', () => {
  return {
    previewCleanUp: mocks.previewCleanUp,
    applyCleanUpPreview: vi.fn(),
    cancelCleanUpPreview: vi.fn(),
  }
})

beforeEach(() => {
  mocks.encodeMask.mockReset().mockResolvedValue('encoded-mask')
  mocks.uploadMaskPng.mockReset().mockResolvedValue('mask-1')
  mocks.deleteMaskFiles.mockReset().mockResolvedValue(undefined)
  mocks.previewCleanUp.mockReset().mockResolvedValue(PREVIEW)
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('keeps strokes while the model is missing and runs them once it installs', async () => {
  const onClearMask = vi.fn()
  const download = downloadStub()

  const { result, rerender } = renderPreview({
    engine: 'fast',
    isModelInstalled: false,
    download,
    onClearMask,
  })

  act(() => {
    result.current.onEditEnd(new Uint8Array(16).fill(255))
  })

  await sleep(350)

  expect(mocks.encodeMask).not.toHaveBeenCalled()
  expect(mocks.previewCleanUp).not.toHaveBeenCalled()
  expect(result.current.hint).toBe('Download the model to apply')

  rerender({ engine: 'fast', isModelInstalled: true, download, onClearMask })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })

  expect(mocks.encodeMask).toHaveBeenCalledTimes(1)
  expect(mocks.uploadMaskPng).toHaveBeenCalledTimes(1)

  expect(mocks.previewCleanUp).toHaveBeenCalledWith(
    {
      source: { recordKind: 'image', recordId: 'record-1', outputId: 'version-1' },
      base: undefined,
      maskId: 'mask-1',
      engine: 'fast',
    },
    expect.any(AbortSignal),
  )

  await waitFor(() => {
    expect(onClearMask).toHaveBeenCalledTimes(1)
  })
})

it('replays a tier switch once the new tier installs', async () => {
  mocks.previewCleanUp
    .mockResolvedValueOnce(PREVIEW)
    .mockResolvedValueOnce({ ...PREVIEW, workingToken: 'token-2' })

  const onClearMask = vi.fn()
  const download = downloadStub()

  const { result, rerender } = renderPreview({
    engine: 'fast',
    isModelInstalled: true,
    download,
    onClearMask,
  })

  act(() => {
    result.current.onEditEnd(new Uint8Array(16).fill(255))
  })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })

  await waitFor(() => {
    expect(result.current.current?.workingToken).toBe('token-1')
  })

  mocks.previewCleanUp.mockClear()
  rerender({ engine: 'quality', isModelInstalled: false, download, onClearMask })

  await waitFor(() => {
    expect(result.current.hint).toBe('Download the model to apply')
  })

  expect(mocks.previewCleanUp).not.toHaveBeenCalled()
  expect(result.current.hint).toBe('Download the model to apply')

  rerender({ engine: 'quality', isModelInstalled: true, download, onClearMask })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })

  expect(mocks.previewCleanUp).toHaveBeenCalledWith(
    expect.objectContaining({ engine: 'quality' }),
    expect.any(AbortSignal),
  )

  await waitFor(() => {
    expect(result.current.current?.workingToken).toBe('token-2')
  })

  act(() => {
    result.current.undo()
  })

  expect(result.current.current).toBeNull()
})

it('drops a pending stroke when undo runs before the model installs', async () => {
  const onClearMask = vi.fn()
  const download = downloadStub()

  const { result, rerender } = renderPreview({
    engine: 'fast',
    isModelInstalled: false,
    download,
    onClearMask,
  })

  act(() => {
    result.current.onEditEnd(new Uint8Array(16).fill(255))
  })

  act(() => {
    result.current.undo()
  })

  rerender({ engine: 'fast', isModelInstalled: true, download, onClearMask })
  await sleep(350)

  expect(mocks.encodeMask).not.toHaveBeenCalled()
  expect(mocks.previewCleanUp).not.toHaveBeenCalled()
})

it('drops a pending missing model run when redo runs', async () => {
  mocks.previewCleanUp
    .mockRejectedValueOnce(
      new ApiError({ status: 409, message: 'model_missing:migan-512', body: MISSING_BODY }),
    )
    .mockResolvedValueOnce(PREVIEW)

  const onClearMask = vi.fn()
  const download = downloadStub()

  const { result } = renderPreview({
    engine: 'fast',
    isModelInstalled: true,
    download,
    onClearMask,
  })

  act(() => {
    result.current.onEditEnd(new Uint8Array(16).fill(255))
  })

  await waitFor(() => {
    expect(download.openFor).toHaveBeenCalledWith(['migan-512'], expect.any(Function))
  })

  const onReady = vi.mocked(download.openFor).mock.calls[0]?.[1]

  act(() => {
    result.current.redo()
  })

  act(() => {
    onReady?.()
  })

  await sleep(350)

  expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
})

it('clears a stale pending run when the engine changes while the model is missing', async () => {
  mocks.previewCleanUp
    .mockRejectedValueOnce(
      new ApiError({ status: 409, message: 'model_missing:migan-512', body: MISSING_BODY }),
    )
    .mockResolvedValueOnce(PREVIEW)

  const onClearMask = vi.fn()
  const download = downloadStub()

  const { result, rerender } = renderPreview({
    engine: 'fast',
    isModelInstalled: true,
    download,
    onClearMask,
  })

  act(() => {
    result.current.onEditEnd(new Uint8Array(16).fill(255))
  })

  await waitFor(() => {
    expect(download.openFor).toHaveBeenCalledWith(['migan-512'], expect.any(Function))
  })

  const onReady = vi.mocked(download.openFor).mock.calls[0]?.[1]

  rerender({ engine: 'quality', isModelInstalled: false, download, onClearMask })
  rerender({ engine: 'quality', isModelInstalled: true, download, onClearMask })

  act(() => {
    onReady?.()
  })

  await sleep(350)

  expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
})
