'use client'

import { useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { type ToolRecord, toolSourceForCreate } from '@/core/schemas/tool-record'
import { combineMasks } from '@/core/tools/mask/masks'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { startToolRun } from '@/features/tools/tool-run'
import { trackToolRun } from '@/features/tools/tool-run-track'
import type { ToolRunSourcePreview } from '@/features/tools/tool-run-types'
import { findToolVersion } from '@/features/tools/tool-run-version'
import { uploadMaskPng } from '@/lib/api/masks'
import { thumbUrl } from '@/lib/api/media-urls'
import { cancelTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { closeMaskEditor } from '../mask/mask-editor-store'
import { encodeMask } from '../mask/mask-encode'
import type { MaskEditorTarget } from '../mask/use-mask-target'
import { openMissingModels } from '../open-missing-models'
import type { ToolModelDownload } from '../use-tool-model-download'
import { cleanUpSourceOf } from './clean-up-source'

const CLEAN_UP_PROMPT = 'Clean up the masked area'

interface UseCleanUpRunParams {
  target: MaskEditorTarget | null
  masks: Uint8Array[]
  hasContent: boolean
  selected: ToolAvailabilityEntry | null
  download: ToolModelDownload
}

export interface CleanUpRunState {
  isRunning: boolean
  canRun: boolean
  onRun: () => void
  onCancel: () => void
}

interface RunBuiltinParams {
  target: MaskEditorTarget
  selected: ToolAvailabilityEntry
  masks: Uint8Array[]
  onJobId: (jobId: string) => void
}

function sourcePreviewOf(target: MaskEditorTarget): ToolRunSourcePreview | undefined {
  if (target.destination !== 'new-item' || isNil(target.recordId)) {
    return undefined
  }

  if (isNil(target.backdropRef)) {
    return { thumbSrc: target.src, label: 'from history' }
  }

  return { thumbSrc: thumbUrl({ ref: target.backdropRef, w: 640 }), label: 'from history' }
}

async function runBuiltin(params: RunBuiltinParams): Promise<ToolRecord | null> {
  const { target, selected, masks, onJobId } = params

  const source = cleanUpSourceOf(target)

  if (isNil(source)) {
    return null
  }

  const mask = combineMasks(masks, target.width * target.height)
  const encoded = await encodeMask({ mask, width: target.width, height: target.height })
  const maskId = await uploadMaskPng(encoded)
  const engine = selected.tier === 'quality' ? 'quality' : 'fast'

  const started = await startToolRun(
    {
      role: 'clean_up',
      engine: 'builtin',
      source: toolSourceForCreate(source),
      fromVersionId: target.versionId,
      inputs: { engine, maskId },
      destination: target.destination,
    },
    sourcePreviewOf(target),
  )

  onJobId(started.id)

  const record = await trackToolRun(started.id).onComplete()
  const versionId = await findToolVersion(record)

  if (isNil(target.destination) && !isNil(target.recordId) && !isNil(versionId)) {
    useHistoryVersionStore.getState().openVersion({ recordId: target.recordId, versionId })
  }

  return record
}

interface RunCustomParams {
  target: MaskEditorTarget
  selected: ToolAvailabilityEntry
  masks: Uint8Array[]
  onJobId: (jobId: string) => void
}

async function runCustom(params: RunCustomParams): Promise<ToolRecord | null> {
  const { target, selected, masks, onJobId } = params
  const source = cleanUpSourceOf(target)

  if (isNil(source) || isNil(target.recordId)) {
    return null
  }

  const mask = combineMasks(masks, target.width * target.height)
  const encoded = await encodeMask({ mask, width: target.width, height: target.height })
  const maskId = await uploadMaskPng(encoded)

  const record = await startToolRun(
    {
      role: 'inpaint',
      engine: 'custom',
      source: toolSourceForCreate(source),
      fromVersionId: target.versionId,
      inputs: { prompt: CLEAN_UP_PROMPT },
      masks: [maskId],
      destination: target.destination,
      binding: {
        provider: 'custom',
        endpointId: selected.endpointId,
        modelId: selected.modelId,
        pricing: { mode: 'model', usd: 0 },
      },
    },
    sourcePreviewOf(target),
  )

  onJobId(record.id)

  return trackToolRun(record.id).onComplete()
}

/**
 * Runs the selected clean up engine on the painted mask set.
 */
export function useCleanUpRun(params: UseCleanUpRunParams): CleanUpRunState {
  const { target, masks, hasContent, selected, download } = params
  const [isRunning, setIsRunning] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const didCancel = useRef(false)

  const handleRun = (): void => {
    if (isNil(target) || isNil(selected) || !hasContent || isRunning) {
      return
    }

    didCancel.current = false
    setIsRunning(true)

    const action = async (): Promise<void> => {
      let record: ToolRecord | null = null

      if (selected.engine === 'builtin') {
        record = await runBuiltin({ target, selected, masks, onJobId: setJobId })
      } else {
        record = await runCustom({ target, selected, masks, onJobId: setJobId })
      }

      if (isNil(record)) {
        return
      }

      if (openMissingModels(download, record.error)) {
        return
      }

      closeMaskEditor()
    }

    void action()
      .catch((error: unknown) => {
        if (!didCancel.current) {
          toastError(error)
        }
      })
      .finally(() => {
        setIsRunning(false)
        setJobId(null)
      })
  }

  const handleCancel = (): void => {
    didCancel.current = true

    if (!isNil(jobId)) {
      void cancelTool(jobId)
    }

    closeMaskEditor()
  }

  return { isRunning, canRun: hasContent && !isRunning, onRun: handleRun, onCancel: handleCancel }
}
