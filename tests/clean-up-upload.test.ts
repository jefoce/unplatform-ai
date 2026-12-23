// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { modelLicense } from '@/core/models/model-schema'
import type { ModelInstallView } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { openToolCleanUpUpload } from '@/features/generator/generate/open-tool-clean-up'
import { checkSelectedModel } from '@/features/tools/clean-up/check-selected-model'
import { cleanUpSourceOf } from '@/features/tools/clean-up/clean-up-source'
import { useCleanUpEngines } from '@/features/tools/clean-up/use-clean-up-engines'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import type { MaskEditorTarget } from '@/features/tools/mask/use-mask-target'

import { modelDownloadStub } from './helpers/model-download-stub'

const mocks = vi.hoisted(() => {
  return { models: [] as ModelInstallView[] }
})

vi.mock('@/features/tools/use-builtin-models', () => {
  return {
    useBuiltinModels: () => {
      return mocks.models
    },
  }
})

vi.mock('swr', () => {
  return {
    default: () => {
      return { data: undefined }
    },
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
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

function modelView(id: string, state: ModelInstallView['state']): ModelInstallView {
  return {
    id,
    toolRole: 'clean_up',
    title: id,
    tier: 'fast',
    floor: 0,
    license: modelLicense('MIT'),
    licenseNotice: null,
    state,
    bytesOnDisk: 0,
    totalBytes: 0,
    error: null,
    errorKind: null,
  }
}

function targetOf(overrides: Partial<MaskEditorTarget> = {}): MaskEditorTarget {
  return {
    recordId: null,
    uploadId: null,
    versionId: null,
    src: '/api/media/uploads/upload-1',
    width: 16,
    height: 16,
    hasAlpha: false,
    maskRefs: [],
    backdropRef: null,
    label: 'upload',
    mode: 'clean-up',
    ...overrides,
  }
}

beforeEach(() => {
  mocks.models = []
  useMaskEditorStore.getState().close()
})

afterEach(() => {
  cleanup()
})

describe('clean up upload input', () => {
  it('reads an upload source from an upload target', () => {
    const source = cleanUpSourceOf(targetOf({ uploadId: 'upload-1' }))

    expect(source).toEqual({ uploadId: 'upload-1' })
  })

  it('reads a record source from a record target', () => {
    const source = cleanUpSourceOf(targetOf({ recordId: 'record-1', versionId: 'version-1' }))

    expect(source).toEqual({
      recordKind: 'image',
      recordId: 'record-1',
      outputId: 'version-1',
    })
  })

  it('opens the clean up editor on an upload as a new item', () => {
    openToolCleanUpUpload({
      upload: {
        uploadId: 'upload-1',
        src: '/api/media/uploads/upload-1',
        width: 640,
        height: 480,
        hasAlpha: true,
      },
      source: SOURCE,
    })

    const request = useMaskEditorStore.getState().request

    expect(request).toMatchObject({
      recordId: null,
      versionId: null,
      uploadId: 'upload-1',
      src: '/api/media/uploads/upload-1',
      width: 640,
      height: 480,
      hasAlpha: true,
      mode: 'clean-up',
      destination: 'new-item',
      source: SOURCE,
    })
  })

  it('checks the selected builtin model before opening the editor', () => {
    const check = vi.fn()
    const onReady = vi.fn()

    checkSelectedModel({
      selected: SOURCE,
      download: { ...modelDownloadStub(), check },
      onReady,
    })

    expect(check).toHaveBeenCalledWith({ modelIds: ['migan-512'], onReady })
  })

  it('checks no model for a custom engine', () => {
    const check = vi.fn()

    checkSelectedModel({
      selected: { ...SOURCE, engine: 'custom', endpointId: 'endpoint-1' },
      download: { ...modelDownloadStub(), check },
      onReady: () => {},
    })

    expect(check).toHaveBeenCalledWith({ modelIds: [], onReady: expect.any(Function) })
  })

  it('reports missing builtin models as not installed', () => {
    const { result } = renderHook(() => {
      return useCleanUpEngines(null)
    })

    expect(result.current.sources.length).toBeGreaterThan(0)

    expect(
      result.current.sources.every((source) => {
        return !source.installed
      }),
    ).toBe(true)

    expect(result.current.selected?.modelId).toBe('migan-512')
    expect(result.current.selected?.installed).toBe(false)
  })

  it('reports installed builtin models from the catalog', () => {
    mocks.models = [modelView('migan-512', 'installed')]

    const { result } = renderHook(() => {
      return useCleanUpEngines(null)
    })

    expect(result.current.sources[0]?.installed).toBe(true)
  })
})
