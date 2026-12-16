import { renderHook } from '@testing-library/react'
import { vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import type { CleanUpEngineId } from '@/core/tools/clean-up'
import { useCleanUpPreview } from '@/features/tools/clean-up/use-clean-up-preview'
import type { MaskEditorTarget } from '@/features/tools/mask/use-mask-target'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

export const TARGET: MaskEditorTarget = {
  recordId: 'record-1',
  uploadId: null,
  versionId: 'version-1',
  src: '/api/media/images/source.png',
  width: 4,
  height: 4,
  hasAlpha: false,
  maskRefs: [],
  backdropRef: null,
  label: 'saved output',
  mode: 'clean-up',
}

export const PREVIEW = {
  workingToken: 'token-1',
  url: '/api/tools/clean-up/preview?token=token-1',
  width: 4,
  height: 4,
}

export const MISSING_BODY = {
  code: 'model_missing',
  models: [{ id: 'migan-512', title: 'Fast', bytes: 1 }],
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export function downloadStub(params: { models?: ModelInstallView[] } = {}): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: params.models ?? [],
    check: vi.fn(),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
  }
}

export function failedModel(): ModelInstallView {
  return {
    id: 'migan-512',
    toolRole: null,
    title: 'Fast MI-GAN 512 Places2',
    tier: 'fast',
    floor: 0,
    license: { id: 'mit', url: 'https://example.com/license' },
    licenseNotice: null,
    state: 'failed',
    bytesOnDisk: 0,
    totalBytes: 10,
    error: 'Network down',
    errorKind: 'network',
  }
}

export interface PreviewProps {
  engine: CleanUpEngineId | null
  isModelInstalled: boolean
  download: ToolModelDownload
  onClearMask: () => void
}

export function renderPreview(initial: PreviewProps) {
  return renderHook(
    (props: PreviewProps) => {
      return useCleanUpPreview({
        target: TARGET,
        engine: props.engine,
        isModelInstalled: props.isModelInstalled,
        width: TARGET.width,
        height: TARGET.height,
        onClearMask: props.onClearMask,
        download: props.download,
      })
    },
    { initialProps: initial },
  )
}
