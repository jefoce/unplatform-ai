// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ApiError } from '@/lib/fetcher'

import {
  downloadStub,
  failedModel,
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

it('shows a failed download reason and keeps the pending stroke', async () => {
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

  download.models = [failedModel()]
  rerender({ engine: 'fast', isModelInstalled: false, download, onClearMask })

  await waitFor(() => {
    expect(result.current.hint).toBe(
      'Could not reach Hugging Face. Check your connection and try again.',
    )
  })

  await sleep(350)

  expect(mocks.previewCleanUp).not.toHaveBeenCalled()

  rerender({ engine: 'fast', isModelInstalled: true, download, onClearMask })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })
})

it('shows a cancelled download reason and keeps the pending stroke', async () => {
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
    result.current.onDownloadCancel()
  })

  expect(download.cancel).toHaveBeenCalledTimes(1)
  expect(result.current.hint).toBe('Download cancelled')

  await sleep(350)

  expect(mocks.previewCleanUp).not.toHaveBeenCalled()

  rerender({ engine: 'fast', isModelInstalled: true, download, onClearMask })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })
})

it('waits on a server model missing error and replays when the download finishes', async () => {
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
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(1)
  })

  await waitFor(() => {
    expect(download.openFor).toHaveBeenCalledWith(['migan-512'], expect.any(Function))
  })

  expect(result.current.hint).toBeNull()
  expect(result.current.error).toBeNull()

  const onReady = vi.mocked(download.openFor).mock.calls[0]?.[1]

  act(() => {
    onReady?.()
  })

  await waitFor(() => {
    expect(mocks.previewCleanUp).toHaveBeenCalledTimes(2)
  })

  await waitFor(() => {
    expect(onClearMask).toHaveBeenCalledTimes(1)
  })
})
