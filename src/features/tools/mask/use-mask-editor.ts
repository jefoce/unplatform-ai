'use client'

import { useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { MaskColor, MaskSlot } from '@/core/tools/mask/masks'
import type { MaskDelta } from '@/core/tools/mask/undo-stack'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import {
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import { type MaskEditorRequest, useMaskEditorStore } from './mask-editor-store'
import { type MaskEditTool } from './mask-editor-types'
import { type MaskCutoutState, useMaskCutout } from './use-mask-cutout'
import { type MaskExportState, useMaskExport } from './use-mask-export'
import { type MaskHistoryState, useMaskHistory } from './use-mask-history'
import { useMaskKeys } from './use-mask-keys'
import { type MaskOperationsState, useMaskOperations } from './use-mask-operations'
import { type MaskSegmentState, useMaskSegment } from './use-mask-segment'
import { type MaskSetState, useMaskSet } from './use-mask-set'
import { type MaskEditorTarget, useMaskTarget } from './use-mask-target'
import { type RunWithState, useRunWith } from './use-run-with'

export interface MaskEditorState {
  src: string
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
  redrawKey: number
  isCutting: boolean
  canCutout: boolean
  canExport: boolean
  isLoading: boolean
  versions: EditVersion[]
  versionId: string | null
  versionLabel: string
  maskSlots: MaskSlot[]
  activeMaskId: MaskColor | null
  canAddMask: boolean
  canDeleteMask: boolean
  isSegmenting: boolean
  isSegmentDialogOpen: boolean
  segmentDialogModelId: string | null
  segmentSources: ToolAvailabilityEntry[]
  segmentSelectedKey: string | null
  onSelectSegmentModel: (value: string) => void
  onSegmentDownload: (modelId: string) => void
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
  onStroke: (delta: MaskDelta) => void
  onSelectVersion: (versionId: string) => void
  onAddMask: () => void
  onSelectMask: (id: MaskColor) => void
  onDeleteMask: () => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onCutout: () => void
  onExport: () => void
  onSegmentDialogOpenChange: (isOpen: boolean) => void
  onSegmentModelReady: () => void
  runWith: RunWithState
}

interface MaskView {
  src: string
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
      width: 0,
      height: 0,
      versionId: null,
      versionLabel: 'saved output',
    }
  }

  return {
    src: target.src,
    width: target.width,
    height: target.height,
    versionId: target.versionId,
    versionLabel: target.label,
  }
}

interface EditorStateParams {
  view: MaskView
  history: MaskHistoryState
  maskSet: MaskSetState
  segment: MaskSegmentState
  cutout: MaskCutoutState
  maskExport: MaskExportState
  runWith: RunWithState
  operations: MaskOperationsState
  tool: MaskEditTool
  radius: number
  hardness: number
  isLoading: boolean
  versions: EditVersion[]
  onToolChange: (tool: MaskEditTool) => void
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onSelectVersion: (versionId: string) => void
  onCutout: () => void
}

function editorStateOf(params: EditorStateParams): MaskEditorState {
  const { view, history, maskSet, segment, cutout, maskExport, runWith, operations } = params
  const { tool, radius, hardness, isLoading, versions } = params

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
    redrawKey: history.redrawKey,
    isCutting: cutout.isCutting,
    canCutout: cutout.canCutout,
    canExport: maskExport.canExport,
    isLoading,
    versions,
    maskSlots: maskSet.slots,
    activeMaskId: maskSet.activeId,
    canAddMask: maskSet.canAdd,
    canDeleteMask: maskSet.canDelete,
    isSegmenting: segment.isSegmenting,
    isSegmentDialogOpen: segment.isDialogOpen,
    segmentDialogModelId: segment.dialogModelId,
    segmentSources: segment.sources,
    segmentSelectedKey: segment.selectedKey,
    onSelectSegmentModel: segment.onSelectModel,
    onSegmentDownload: segment.onDownload,
    onToolChange: params.onToolChange,
    onRadiusChange: params.onRadiusChange,
    onHardnessChange: params.onHardnessChange,
    ...operations,
    onUndo: history.undo,
    onRedo: history.redo,
    onStroke: history.commitStroke,
    onSelectVersion: params.onSelectVersion,
    onAddMask: maskSet.onAdd,
    onSelectMask: maskSet.onSelect,
    onDeleteMask: maskSet.onDelete,
    onSegmentPoint: segment.onPoint,
    onSegmentBox: segment.onBox,
    onCutout: params.onCutout,
    onExport: maskExport.onExport,
    onSegmentDialogOpenChange: segment.onDialogOpenChange,
    onSegmentModelReady: segment.onModelReady,
    runWith,
  }
}

/**
 * Full-resolution mask state, undo, keys, segment prompts and the cut-out request.
 */
export function useMaskEditor(request: MaskEditorRequest | null): MaskEditorState {
  const { target, size, versions, isLoading, mutate } = useMaskTarget(request)
  const history = useMaskHistory(size ?? { width: 0, height: 0 })
  const maskSet = useMaskSet({ target, size, history })

  const segment = useMaskSegment({
    target,
    width: target?.width ?? 0,
    height: target?.height ?? 0,
    activeId: maskSet.activeId,
    onMask: history.commit,
  })

  const cutout = useMaskCutout({
    target,
    masks: maskSet.masks,
    hasContent: maskSet.hasContent,
    save: maskSet.save,
    mutate,
  })

  const runWith = useRunWith({ target, hasMasks: maskSet.hasContent })

  const maskExport = useMaskExport({
    target,
    mask: history.mask,
    hasContent: maskSet.hasContent,
  })

  const operations = useMaskOperations({ history, target })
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

  const onCutout = () => {
    void cutout.onCutout()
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

  return editorStateOf({
    view,
    history,
    maskSet,
    segment,
    cutout,
    maskExport,
    runWith,
    operations,
    tool,
    radius,
    hardness,
    isLoading,
    versions,
    onToolChange: setTool,
    onRadiusChange,
    onHardnessChange,
    onSelectVersion,
    onCutout,
  })
}
