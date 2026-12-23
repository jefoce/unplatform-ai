// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { maskHasContent } from '@/core/tools/mask/masks'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useCleanUpRun } from '@/features/tools/clean-up/use-clean-up-run'
import { areasFromMasks } from '@/features/tools/mask/mask-area-model'
import type { MaskEditorRequest } from '@/features/tools/mask/mask-editor-store'
import { type MaskEditorTarget, resolveTarget } from '@/features/tools/mask/use-mask-target'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

const mocks = vi.hoisted(() => {
  return {
    cancelTool: vi.fn(),
    encodeMask: vi.fn(),
    findToolVersion: vi.fn(),
    saveMaskSet: vi.fn(),
    startToolRun: vi.fn(),
    trackToolRun: vi.fn(),
    uploadMaskPng: vi.fn(),
  }
})

vi.mock('@/features/tools/tool-run', () => {
  return { startToolRun: mocks.startToolRun }
})

vi.mock('@/features/tools/tool-run-track', () => {
  return { trackToolRun: mocks.trackToolRun }
})

vi.mock('@/features/tools/tool-run-version', () => {
  return { findToolVersion: mocks.findToolVersion }
})

vi.mock('@/lib/api/masks', () => {
  return { uploadMaskPng: mocks.uploadMaskPng }
})

vi.mock('@/lib/api/tools', () => {
  return { cancelTool: mocks.cancelTool, saveMaskSet: mocks.saveMaskSet }
})

vi.mock('@/features/tools/mask/mask-encode', () => {
  return { encodeMask: mocks.encodeMask }
})

function downloadStub(): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: vi.fn(),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
  }
}

function builtinSource(): ToolAvailabilityEntry {
  return {
    role: 'clean_up',
    engine: 'builtin',
    endpointId: null,
    modelId: 'migan',
    title: 'Clean up',
    kind: 'image',
    maskMax: 0,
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
}

function customSource(): ToolAvailabilityEntry {
  return {
    role: 'inpaint',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'demo.clean-up',
    title: 'Demo Clean Up',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function maskTarget(): MaskEditorTarget {
  return {
    recordId: 'record-one',
    uploadId: null,
    versionId: null,
    src: 'media/record-one',
    width: 4,
    height: 4,
    hasAlpha: false,
    maskRefs: [],
    backdropRef: null,
    label: 'mask',
    mode: 'clean-up',
    destination: undefined,
  }
}

beforeEach(() => {
  mocks.cancelTool.mockReset()
  mocks.encodeMask.mockReset().mockResolvedValue('mask-data-url')
  mocks.findToolVersion.mockReset()
  mocks.saveMaskSet.mockReset()
  mocks.startToolRun.mockReset().mockResolvedValue({ id: 'job-1' })

  mocks.trackToolRun.mockReset().mockReturnValue({
    onComplete: () => {
      return new Promise(() => {})
    },
  })

  mocks.uploadMaskPng.mockReset().mockResolvedValue('mask-id')
})

describe('clean up builtin run cancel', () => {
  it('cancels the started run when Escape fires during a builtin run', async () => {
    const { result } = renderHook(() => {
      return useCleanUpRun({
        target: maskTarget(),
        masks: [new Uint8Array(16).fill(255)],
        hasContent: true,
        selected: builtinSource(),
        download: downloadStub(),
      })
    })

    await act(async () => {
      result.current.onRun()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(mocks.trackToolRun).toHaveBeenCalledWith('job-1')
    })

    act(() => {
      result.current.onCancel()
    })

    expect(mocks.cancelTool).toHaveBeenCalledWith('job-1')
    expect(mocks.findToolVersion).not.toHaveBeenCalled()
  })
})

describe('clean up custom run', () => {
  it('uploads the painted mask and attaches its id to the custom run', async () => {
    const { result } = renderHook(() => {
      return useCleanUpRun({
        target: maskTarget(),
        masks: [new Uint8Array(16).fill(255)],
        hasContent: true,
        selected: customSource(),
        download: downloadStub(),
      })
    })

    await act(async () => {
      result.current.onRun()
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(mocks.startToolRun).toHaveBeenCalled()
    })

    expect(mocks.uploadMaskPng).toHaveBeenCalledWith('mask-data-url')

    expect(mocks.startToolRun.mock.calls[0]?.[0]).toMatchObject({
      role: 'inpaint',
      engine: 'custom',
      masks: ['mask-id'],
    })

    expect(mocks.saveMaskSet).not.toHaveBeenCalled()
  })
})

function version(params: { id: string; masks?: string[] }): EditVersion {
  return {
    id: params.id,
    parentId: null,
    toolId: 'clean_up',
    file: `${params.id}.png`,
    width: 240,
    height: 160,
    hasAlpha: true,
    label: 'Mask edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    masks: params.masks,
  }
}

function request(overrides: Partial<MaskEditorRequest>): MaskEditorRequest {
  return {
    recordId: 'record-1',
    versionId: 'v1',
    uploadId: null,
    src: '/api/media/source.png',
    width: 240,
    height: 160,
    hasAlpha: false,
    ...overrides,
  }
}

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'v1',
  versions: [version({ id: 'v1', masks: ['edits/mask-1.png'] })],
}

describe('clean up initial mask', () => {
  it('opens with no stored mask from the version', () => {
    const target = resolveTarget({
      request: request({ mode: 'clean-up' }),
      stack: STACK,
    })

    expect(target?.maskRefs).toEqual([])
  })

  it('keeps the stored masks for the mask editor', () => {
    const target = resolveTarget({ request: request({ mode: 'mask' }), stack: STACK })

    expect(target?.maskRefs).toHaveLength(1)
  })

  it('starts a new clean up session with zero painted pixels', () => {
    const areas = areasFromMasks({ masks: [], width: 4, height: 4 })

    const isPainted = areas.some((area) => {
      return maskHasContent(area.mask)
    })

    expect(isPainted).toBe(false)
  })
})
