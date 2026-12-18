'use client'

import { useEffect, useRef, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { type ToolSource, toolSourceForCreate } from '@/core/schemas/tool-record'
import type { MaskPrompt } from '@/core/tools/mask/masks'
import type { SegmentToolInput } from '@/core/tools/tool-inputs'
import {
  isModelMissingError,
  missingModelIdsOf,
  type ToolAvailabilityEntry,
} from '@/core/tools/tool-types'
import { segmentTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { toolActivityOwnerOf } from '../tool-activity-store'
import { type ToolModelDownload, useToolModelDownload } from '../use-tool-model-download'
import { loadMaskBytes } from './mask-raster'
import type { MaskEditorTarget } from './use-mask-target'

interface UseSegmentRunParams {
  target: MaskEditorTarget | null
  width: number
  height: number
  activeAreaId: string | null
  onMask: (mask: Uint8Array) => void
  selected: ToolAvailabilityEntry | null
}

export interface SegmentRunState {
  isSegmenting: boolean
  download: ToolModelDownload
  execute: (prompt: MaskPrompt) => Promise<void>
  onDownload: (modelId: string) => void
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

function selectedModelIds(selected: ToolAvailabilityEntry | null): string[] {
  if (isNil(selected)) {
    return []
  }

  return [selected.modelId]
}

function errorModelIds(message: string, selected: ToolAvailabilityEntry | null): string[] {
  if (!isModelMissingError(message)) {
    return []
  }

  const ids = missingModelIdsOf(message)

  if (!isEmpty(ids)) {
    return ids
  }

  return selectedModelIds(selected)
}

function isSameArea(areaId: string | null, current: string | null): boolean {
  return !isNil(areaId) && current === areaId
}

/**
 * Runs one segmentation with the selected tier and handles the missing pack path.
 */
export function useSegmentRun(params: UseSegmentRunParams): SegmentRunState {
  const { target, width, height, activeAreaId, onMask, selected } = params

  const download = useToolModelDownload({
    owner: toolActivityOwnerOf({ toolKind: 'mask', target }),
  })

  const [isSegmenting, setIsSegmenting] = useState(false)
  const isRunning = useRef(false)
  const activeAreaIdRef = useRef(activeAreaId)

  useEffect(() => {
    activeAreaIdRef.current = activeAreaId
  }, [activeAreaId])

  async function runSegment(next: MaskPrompt): Promise<void> {
    if (isNil(target) || width <= 0 || height <= 0 || isRunning.current) {
      return
    }

    const areaId = activeAreaId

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

      const result = await segmentTool({ source: toolSourceForCreate(source), inputs })
      const mask = await loadMaskBytes({ src: result.mask, width, height })

      if (isSameArea(areaId, activeAreaIdRef.current)) {
        onMask(mask)
      }
    } catch (error) {
      const missingIds = errorModelIds(messageOf(error), selected)

      if (isEmpty(missingIds)) {
        toastError(error)

        return
      }

      download.openFor(missingIds, () => {
        void execute(next)
      })
    } finally {
      isRunning.current = false
      setIsSegmenting(false)
    }
  }

  function execute(next: MaskPrompt): Promise<void> {
    if (isNil(target) || width <= 0 || height <= 0 || isRunning.current) {
      return Promise.resolve()
    }

    const modelIds = selectedModelIds(selected)

    download.check({
      modelIds,
      onReady: () => {
        void runSegment(next)
      },
    })

    return Promise.resolve()
  }

  const handleDownload = (modelId: string) => {
    download.openFor([modelId])
  }

  return {
    isSegmenting,
    download,
    execute,
    onDownload: handleDownload,
  }
}
