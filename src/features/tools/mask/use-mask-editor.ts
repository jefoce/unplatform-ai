'use client'

import { useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'
import type { EditVersion } from '@/core/schemas/edit-stack'

import {
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import { type MaskEditorRequest, useMaskEditorStore } from './mask-editor-store'
import { type MaskEditTool } from './mask-editor-types'
import { useMaskHistory } from './use-mask-history'
import { useMaskKeys } from './use-mask-keys'
import { useMaskOperations } from './use-mask-operations'
import { useMaskSave } from './use-mask-save'
import { type MaskEditorTarget, useMaskTarget } from './use-mask-target'

export interface MaskEditorState {
  src: string
  maskSrc: string | null
  width: number
  height: number
  mask: Uint8Array | null
  tool: MaskEditTool
  radius: number
  hardness: number
  growStep: number
  featherStep: number
  canUndo: boolean
  canRedo: boolean
  isSaving: boolean
  isLoading: boolean
  versions: EditVersion[]
  versionId: string | null
  versionLabel: string
  onToolChange: (tool: MaskEditTool) => void
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onOperation: (operation: MaskOperation) => void
  onInvert: () => void
  onGrow: () => void
  onShrink: () => void
  onFeather: () => void
  onClear: () => void
  onUndo: () => void
  onRedo: () => void
  onMaskLoaded: (mask: Uint8Array) => void
  onCommit: (mask: Uint8Array) => void
  onSelectVersion: (versionId: string) => void
  onSave: () => Promise<void>
}

interface MaskView {
  src: string
  maskSrc: string | null
  width: number
  height: number
  versionId: string | null
  versionLabel: string
}

const DEFAULT_RADIUS_PX = 16
const DEFAULT_HARDNESS = 0.85

function maskViewOf(target: MaskEditorTarget | null): MaskView {
  if (isNil(target)) {
    return {
      src: '',
      maskSrc: null,
      width: 0,
      height: 0,
      versionId: null,
      versionLabel: 'saved output',
    }
  }

  return {
    src: target.src,
    maskSrc: target.maskSrc,
    width: target.width,
    height: target.height,
    versionId: target.versionId,
    versionLabel: target.label,
  }
}

/**
 * Full-resolution mask state, undo, keys and the save request.
 */
export function useMaskEditor(request: MaskEditorRequest | null): MaskEditorState {
  const { target, size, versions, isLoading, mutate } = useMaskTarget(request)
  const history = useMaskHistory(size)
  const operations = useMaskOperations({ history, target })
  const save = useMaskSave({ target, mask: history.mask, mutate })
  const [tool, setTool] = useState<MaskEditTool>('brush')
  const [radius, setRadius] = useState(DEFAULT_RADIUS_PX)
  const [hardness, setHardness] = useState(DEFAULT_HARDNESS)
  const view = maskViewOf(target)

  const onRadiusChange = (nextRadius: number) => {
    setRadius(clamp(nextRadius, MASK_BRUSH_MIN_RADIUS_PX, MASK_BRUSH_MAX_RADIUS_PX))
  }

  const onHardnessChange = (nextHardness: number) => {
    setHardness(clamp(nextHardness, 0, 1))
  }

  const onSelectVersion = (versionId: string) => {
    if (!isNil(request)) {
      useMaskEditorStore.getState().open({ ...request, versionId })
    }
  }

  useMaskKeys({
    isOpen: !isNil(request),
    radius,
    onToolChange: setTool,
    onOperation: operations.onOperation,
    onRadiusChange,
    onUndo: history.undo,
    onRedo: history.redo,
  })

  return {
    ...view,
    mask: history.mask,
    tool,
    radius,
    hardness,
    growStep: MASK_GROW_STEP_PX,
    featherStep: MASK_FEATHER_STEP_PX,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    isSaving: save.isSaving,
    isLoading,
    versions,
    onToolChange: setTool,
    onRadiusChange,
    onHardnessChange,
    ...operations,
    onUndo: history.undo,
    onRedo: history.redo,
    onMaskLoaded: history.load,
    onCommit: history.commit,
    onSelectVersion,
    onSave: save.onSave,
  }
}
