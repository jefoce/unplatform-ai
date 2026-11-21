'use client'

import { useRef } from 'react'

import type { MaskColor, MaskPrompt } from '@/core/tools/mask/masks'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskPromptParams {
  target: MaskEditorTarget | null
  activeId: MaskColor | null
  execute: (prompt: MaskPrompt) => Promise<void>
}

export interface MaskPromptState {
  onPoint: (point: ToolPoint) => void
  onBox: (box: ToolBox) => void
}

/**
 * Keeps the click prompt tied to one editor target.
 */
export function useMaskPrompt(params: UseMaskPromptParams): MaskPromptState {
  const { target, activeId, execute } = params
  const promptRef = useRef<MaskPrompt>({ points: [] })
  const promptKey = `${target?.recordId ?? ''}:${target?.versionId ?? ''}:${activeId ?? ''}`
  const promptKeyRef = useRef('')

  const currentPrompt = (): MaskPrompt => {
    if (promptKeyRef.current === promptKey) {
      return promptRef.current
    }

    promptKeyRef.current = promptKey
    promptRef.current = { points: [] }

    return promptRef.current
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

  return { onPoint, onBox }
}
