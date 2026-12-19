// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useToolBarCleanUp } from '@/features/image-generator/use-tool-bar-clean-up'
import type { ToolInputDisplay } from '@/features/media-picker/tool-input/tool-input-display-types'

import { imageItem } from './helpers/image-details-fixture'
import { modelDownloadStub } from './helpers/model-download-stub'

const mocks = vi.hoisted(() => {
  return {
    selected: null as ToolAvailabilityEntry | null,
    checkSelectedModel: vi.fn(),
    openToolCleanUp: vi.fn(),
    openToolCleanUpUpload: vi.fn(),
  }
})

vi.mock('@/features/tools/clean-up/use-clean-up-engines', () => {
  return {
    useCleanUpEngines: () => {
      return {
        sources: [],
        selectedKey: null,
        selected: mocks.selected,
        onSelect: vi.fn(),
      }
    },
  }
})

vi.mock('@/features/tools/clean-up/check-selected-model', () => {
  return { checkSelectedModel: mocks.checkSelectedModel }
})

vi.mock('@/features/generator/generate/open-tool-clean-up', () => {
  return {
    openToolCleanUp: mocks.openToolCleanUp,
    openToolCleanUpUpload: mocks.openToolCleanUpUpload,
  }
})

const SOURCE: ToolAvailabilityEntry = {
  role: 'clean_up',
  engine: 'builtin',
  endpointId: null,
  modelId: 'migan-512',
  title: 'Fast',
  kind: 'image',
  maskMax: 1,
  priceUsd: null,
  tier: 'fast',
  installed: false,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

function toolStub(versionId: string | null) {
  return {
    toolKind: 'clean_up' as const,
    input: {
      source: { uploadId: 'upload-1' },
      title: 'Saved image',
      mediaKind: 'image' as const,
      recordId: null,
      versionId,
    },
    inputs: null,
    source: null,
    setInput: () => {},
    clearInput: () => {},
    setInputs: () => {},
    setSource: () => {},
    isDisabled: true,
    run: () => {},
  }
}

function uploadDisplay(): ToolInputDisplay {
  return {
    title: 'Saved image',
    thumbSrc: null,
    versionCount: 0,
    versionNumber: null,
    imageItem: null,
    upload: {
      uploadId: 'upload-1',
      src: '/api/media/uploads/upload-1',
      width: 640,
      height: 480,
      hasAlpha: false,
    },
  }
}

afterEach(() => {
  cleanup()
  mocks.selected = null
  mocks.checkSelectedModel.mockReset()
  mocks.openToolCleanUp.mockReset()
  mocks.openToolCleanUpUpload.mockReset()
})

describe('tool bar clean up', () => {
  it('opens the clean up editor on an upload once the model check passes', () => {
    mocks.selected = SOURCE

    mocks.checkSelectedModel.mockImplementation((params: { onReady: () => void }) => {
      params.onReady()
    })

    const { result } = renderHook(() => {
      return useToolBarCleanUp({
        tool: toolStub(null),
        display: uploadDisplay(),
        download: modelDownloadStub(),
      })
    })

    expect(result.current.isReady).toBe(true)

    act(() => {
      expect(result.current.handleRun()).toBe(true)
    })

    expect(mocks.checkSelectedModel).toHaveBeenCalledWith(
      expect.objectContaining({ selected: SOURCE }),
    )

    expect(mocks.openToolCleanUpUpload).toHaveBeenCalledWith({
      upload: uploadDisplay().upload,
      source: SOURCE,
    })
  })

  it('keeps the record clean up path for an image item', () => {
    mocks.selected = SOURCE

    mocks.checkSelectedModel.mockImplementation((params: { onReady: () => void }) => {
      params.onReady()
    })

    const item = imageItem()

    const display: ToolInputDisplay = {
      ...uploadDisplay(),
      imageItem: item,
      upload: null,
    }

    const { result } = renderHook(() => {
      return useToolBarCleanUp({
        tool: toolStub('version-two'),
        display,
        download: modelDownloadStub(),
      })
    })

    act(() => {
      result.current.handleRun()
    })

    expect(mocks.openToolCleanUp).toHaveBeenCalledWith({
      item,
      versionId: 'version-two',
      source: SOURCE,
    })
  })

  it('stays disabled without an input', () => {
    mocks.selected = SOURCE

    const display: ToolInputDisplay = {
      ...uploadDisplay(),
      upload: null,
    }

    const { result } = renderHook(() => {
      return useToolBarCleanUp({
        tool: toolStub(null),
        display,
        download: modelDownloadStub(),
      })
    })

    expect(result.current.isReady).toBe(false)
    expect(result.current.handleRun()).toBe(false)
    expect(mocks.checkSelectedModel).not.toHaveBeenCalled()
  })
})
