import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { MaskColor, MaskSlot } from '@/core/tools/mask/masks'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'

import {
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import { type MaskEditTool } from './mask-editor-types'
import type { MaskApplyState } from './use-mask-apply'
import type { MaskExportState } from './use-mask-export'
import type { MaskHistoryState } from './use-mask-history'
import type { MaskOperationsState } from './use-mask-operations'
import type { MaskSegmentState } from './use-mask-segment'
import type { MaskSetState } from './use-mask-set'
import type { MaskEditorTarget } from './use-mask-target'
import type { RunWithState } from './use-run-with'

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
  isApplying: boolean
  canApply: boolean
  hasContent: boolean
  isPanMode: boolean
  canExport: boolean
  isLoading: boolean
  versions: EditVersion[]
  versionId: string | null
  versionLabel: string
  refs: MaskEditorRef[]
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
  onStrokeMask: (mask: Uint8Array) => void
  onSelectVersion: (versionId: string) => void
  onAddMask: () => void
  onSelectMask: (id: MaskColor) => void
  onDeleteMask: () => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onApply: () => void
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
  refs: MaskEditorRef[]
}

export const DEFAULT_RADIUS_PX = 16
export const DEFAULT_HARDNESS = 0.85

export function maskViewOf(target: MaskEditorTarget | null): MaskView {
  if (isNil(target)) {
    return {
      src: '',
      width: 0,
      height: 0,
      versionId: null,
      versionLabel: 'saved output',
      refs: [],
    }
  }

  return {
    src: target.src,
    width: target.width,
    height: target.height,
    versionId: target.versionId,
    versionLabel: target.label,
    refs: target.refs ?? [],
  }
}

interface EditorStateParams {
  view: MaskView
  history: MaskHistoryState
  maskSet: MaskSetState
  segment: MaskSegmentState
  maskExport: MaskExportState
  runWith: RunWithState
  operations: MaskOperationsState
  tool: MaskEditTool
  radius: number
  hardness: number
  isLoading: boolean
  versions: EditVersion[]
  isPanMode: boolean
  apply: MaskApplyState
  onToolChange: (tool: MaskEditTool) => void
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onSelectVersion: (versionId: string) => void
}

export function editorStateOf(params: EditorStateParams): MaskEditorState {
  const { view, history, maskSet, segment, maskExport, runWith, operations } = params
  const { tool, radius, hardness, isLoading, versions, isPanMode, apply } = params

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
    isApplying: apply.isApplying,
    canApply: apply.canApply,
    hasContent: maskSet.hasContent,
    isPanMode,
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
    onStrokeMask: history.commit,
    onSelectVersion: params.onSelectVersion,
    onAddMask: maskSet.onAdd,
    onSelectMask: maskSet.onSelect,
    onDeleteMask: maskSet.onDelete,
    onSegmentPoint: segment.onPoint,
    onSegmentBox: segment.onBox,
    onApply: apply.onApply,
    onExport: maskExport.onExport,
    onSegmentDialogOpenChange: segment.onDialogOpenChange,
    onSegmentModelReady: segment.onModelReady,
    runWith,
  }
}
