'use client'

import { useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { MaskPrompt } from '@/core/tools/mask/masks'
import type { SegmentToolInput } from '@/core/tools/tool-inputs'
import {
  isModelMissingError,
  missingModelId,
  type ToolAvailabilityEntry,
} from '@/core/tools/tool-types'
import { segmentTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { loadMaskBytes } from './mask-raster'
import type { MaskEditorTarget } from './use-mask-target'

interface UseSegmentRunParams {
  target: MaskEditorTarget | null
  width: number
  height: number
  onMask: (mask: Uint8Array) => void
  selected: ToolAvailabilityEntry | null
}

export interface SegmentRunState {
  isSegmenting: boolean
  isDialogOpen: boolean
  dialogModelId: string | null
  execute: (prompt: MaskPrompt) => Promise<void>
  onDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

function promptSource(target: MaskEditorTarget): ToolSource | null {
  if (isNil(target.recordId)) {
    if (isNil(target.uploadId)) {
      return null
    }

    return { uploadId: target.uploadId }
  }

  return {
    recordKind: 'image',
    recordId: target.recordId,
    outputId: target.versionId ?? undefined,
  }
}

function missingIdFor(message: string, selected: ToolAvailabilityEntry | null): string | null {
  if (!isModelMissingError(message)) {
    return null
  }

  return missingModelId(message) ?? selected?.modelId ?? null
}

/**
 * Runs one segmentation with the selected tier and handles the missing pack path.
 */
export function useSegmentRun(params: UseSegmentRunParams): SegmentRunState {
  const { target, width, height, onMask, selected } = params
  const [isSegmenting, setIsSegmenting] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [dialogModelId, setDialogModelId] = useState<string | null>(null)
  const isRunning = useRef(false)
  const pending = useRef<MaskPrompt | null>(null)

  const execute = async (next: MaskPrompt): Promise<void> => {
    if (isNil(target) || width <= 0 || height <= 0 || isRunning.current) {
      return
    }

    isRunning.current = true
    setIsSegmenting(true)

    try {
      let inputs: SegmentToolInput = next

      if (!isNil(selected)) {
        inputs = { ...next, modelId: selected.modelId }
      }

      const source = promptSource(target)

      if (isNil(source)) {
        return
      }

      const result = await segmentTool({ source, inputs })
      const mask = await loadMaskBytes({ src: result.mask, width, height })

      onMask(mask)
    } catch (error) {
      const missingId = missingIdFor(messageOf(error), selected)

      if (isNil(missingId)) {
        toastError(error)

        return
      }

      pending.current = next
      setDialogModelId(missingId)
      setIsDialogOpen(true)
    } finally {
      isRunning.current = false
      setIsSegmenting(false)
    }
  }

  const handleDialogOpenChange = (isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      setDialogModelId(null)
    }
  }

  const handleDownload = (modelId: string) => {
    setDialogModelId(modelId)
    setIsDialogOpen(true)
  }

  const onModelReady = () => {
    const next = pending.current

    pending.current = null

    if (!isNil(next)) {
      void execute(next)
    }
  }

  return {
    isSegmenting,
    isDialogOpen,
    dialogModelId,
    execute,
    onDownload: handleDownload,
    onDialogOpenChange: handleDialogOpenChange,
    onModelReady,
  }
}
