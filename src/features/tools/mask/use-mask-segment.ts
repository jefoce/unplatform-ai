'use client'

import { useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { MaskColor, MaskPrompt } from '@/core/tools/mask/masks'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import { TOOL_MODEL_MISSING_ERROR } from '@/core/tools/tool-types'
import { segmentTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { loadMaskBytes } from './mask-raster'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskSegmentParams {
  target: MaskEditorTarget | null
  width: number
  height: number
  activeId: MaskColor | null
  onMask: (mask: Uint8Array) => void
}

export interface MaskSegmentState {
  isSegmenting: boolean
  isDialogOpen: boolean
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
  onPoint: (point: ToolPoint) => void
  onBox: (box: ToolBox) => void
}

function promptSource(target: MaskEditorTarget): ToolSource {
  return {
    recordKind: 'image',
    recordId: target.recordId,
    outputId: target.versionId ?? undefined,
  }
}

export function useMaskSegment(params: UseMaskSegmentParams): MaskSegmentState {
  const { target, width, height, activeId, onMask } = params
  const [isSegmenting, setIsSegmenting] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const isRunning = useRef(false)
  const pending = useRef<MaskPrompt | null>(null)
  const promptRef = useRef<MaskPrompt>({ points: [] })
  const promptKey = `${target?.recordId ?? ''}:${target?.versionId ?? ''}:${activeId ?? ''}`
  const promptKeyRef = useRef('')

  const currentPrompt = (): MaskPrompt => {
    if (promptKeyRef.current === promptKey) {
      return promptRef.current
    }

    promptKeyRef.current = promptKey
    promptRef.current = { points: [] }
    pending.current = null

    return promptRef.current
  }

  const execute = async (next: MaskPrompt): Promise<void> => {
    if (isNil(target) || width <= 0 || height <= 0 || isRunning.current) {
      return
    }

    isRunning.current = true
    setIsSegmenting(true)

    try {
      const result = await segmentTool({
        source: promptSource(target),
        inputs: next,
      })

      const mask = await loadMaskBytes({ src: result.mask, width, height })

      onMask(mask)
    } catch (error) {
      if (messageOf(error) === TOOL_MODEL_MISSING_ERROR) {
        pending.current = next
        setIsDialogOpen(true)

        return
      }

      toastError(error)
    } finally {
      isRunning.current = false
      setIsSegmenting(false)
    }
  }

  const onPoint = (point: ToolPoint) => {
    const current = currentPrompt()
    const next = { ...current, points: [...current.points, point] }

    promptRef.current = next
    void execute(next)
  }

  const onBox = (box: ToolBox) => {
    const current = currentPrompt()
    const next = { ...current, box }

    promptRef.current = next
    void execute(next)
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
    onDialogOpenChange: setIsDialogOpen,
    onModelReady,
    onPoint,
    onBox,
  }
}
