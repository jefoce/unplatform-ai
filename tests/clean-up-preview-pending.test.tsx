// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { downloadStub, PREVIEW, renderPreview, sleep } from './helpers/clean-up-preview-fixture'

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

  expect(result.current.current?.workingToken).toBe('token-1')

  mocks.previewCleanUp.mockClear()
  rerender({ engine: 'quality', isModelInstalled: false, download, onClearMask })

  await sleep(350)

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
