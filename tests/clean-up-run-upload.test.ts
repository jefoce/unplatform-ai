// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useCleanUpRun } from '@/features/tools/clean-up/use-clean-up-run'
import type { MaskEditorTarget } from '@/features/tools/mask/use-mask-target'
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
    modelId: 'migan-512',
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

const UPLOAD_TARGET: MaskEditorTarget = {
  recordId: null,
  uploadId: 'upload-1',
  versionId: null,
  src: '/api/media/uploads/upload-1',
  width: 4,
  height: 4,
  hasAlpha: false,
  maskRefs: [],
  backdropRef: null,
  label: 'upload',
  mode: 'clean-up',
  destination: 'new-item',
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

describe('clean up upload run', () => {
  it('starts a builtin clean up on an upload as a new item', async () => {
    const { result } = renderHook(() => {
      return useCleanUpRun({
        target: UPLOAD_TARGET,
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
      expect(mocks.startToolRun).toHaveBeenCalled()
    })

    expect(mocks.startToolRun.mock.calls[0]?.[0]).toMatchObject({
      role: 'clean_up',
      engine: 'builtin',
      source: { uploadId: 'upload-1' },
      destination: 'new-item',
    })
  })
})
