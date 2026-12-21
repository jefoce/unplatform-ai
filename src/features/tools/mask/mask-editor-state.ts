import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

import type { MaskPoint } from './mask-area-geometry'
import type { MaskAreaItem, MaskMagicOutlineState, MaskRefReplaceParams } from './mask-area-model'
import {
  MASK_FEATHER_STEP_PX,
  MASK_GROW_STEP_PX,
  type MaskOperation,
} from './mask-editor-operations'
import type { MaskEditorToolAccess } from './mask-editor-tools'
import { type MaskEditorMode, type MaskEditTool } from './mask-editor-types'
import type { MaskApplyState } from './use-mask-apply'
import type { MaskAreasState } from './use-mask-areas'
import type { MaskCancelGuardState } from './use-mask-cancel-guard'
import type { MaskExportState } from './use-mask-export'
import type { MaskHistoryState } from './use-mask-history'
import type { MaskOperationsState } from './use-mask-operations'
import type { MaskSegmentState } from './use-mask-segment'
import type { MaskEditorTarget } from './use-mask-target'

/**
 * True once the areas for the current target finished loading.
 */
export function isMaskEditorReady(editor: MaskEditorState): boolean {
  return editor.isAreasReady && !editor.isLoading
}

export interface MaskEditorState {
  src: string
  mode: MaskEditorMode
  target: MaskEditorTarget | null
  backdropRef: string | null
  width: number
  height: number
  hasAlpha: boolean
  mask: Uint8Array | null
  masks: Uint8Array[]
  tool: MaskEditTool
  toolAccess: MaskEditorToolAccess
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
  areas: MaskAreaItem[]
  activeAreaId: string | null
  promptMaxChars: number | null
  isAreasReady: boolean
  refUsage: Record<string, number>
  magic: MaskMagicOutlineState | null
  onMagicDone: () => void
  boxPreview: ToolBox | null
  onBoxPreview: (box: ToolBox | null) => void
  isSegmenting: boolean
  segmentDownload: ToolModelDownload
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
  onSelectArea: (id: string) => void
  onCreateBrush: () => void
  onCreateRect: (rect: MaskAreaRect, refId: string | null) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onDeleteArea: (id: string) => void
  onAssignRef: (id: string, refId: string | null) => void
  onUnassignRef: (refId: string) => void
  onRemoveReference: (refId: string) => void
  onRemoveRef: (refId: string) => void
  onReplaceRef: (params: MaskRefReplaceParams) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetPrompt: (id: string, prompt: string) => void
  onSetVersion: (id: string, versionId: string | null) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onApply: () => void
  onCancel: () => void
  onExport: () => void
}

interface MaskView {
  src: string
  mode: MaskEditorMode
  width: number
  height: number
  hasAlpha: boolean
  versionId: string | null
  versionLabel: string
  refs: MaskEditorRef[]
  backdropRef: string | null
}

export const DEFAULT_RADIUS_PX = 16
export const DEFAULT_HARDNESS = 0.85

export function maskViewOf(target: MaskEditorTarget | null): MaskView {
  if (isNil(target)) {
    return {
      src: '',
      mode: 'mask',
      width: 0,
      height: 0,
      hasAlpha: false,
      versionId: null,
      versionLabel: 'saved output',
      refs: [],
      backdropRef: null,
    }
  }

  return {
    src: target.src,
    mode: target.mode,
    width: target.width,
    height: target.height,
    hasAlpha: target.hasAlpha,
    versionId: target.versionId,
    versionLabel: target.label,
    refs: target.refs ?? [],
    backdropRef: target.backdropRef,
  }
}

interface EditorStateParams {
  view: MaskView
  target: MaskEditorTarget | null
  history: MaskHistoryState
  areas: MaskAreasState
  magic: MaskMagicOutlineState | null
  onMagicDone: () => void
  boxPreview: ToolBox | null
  onBoxPreview: (box: ToolBox | null) => void
  segment: MaskSegmentState
  maskExport: MaskExportState
  operations: MaskOperationsState
  tool: MaskEditTool
  toolAccess: MaskEditorToolAccess
  radius: number
  hardness: number
  isLoading: boolean
  versions: EditVersion[]
  promptMaxChars: number | null
  isPanMode: boolean
  apply: MaskApplyState
  cancelGuard: MaskCancelGuardState
  onToolChange: (tool: MaskEditTool) => void
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onSelectVersion: (versionId: string) => void
}

export function editorStateOf(params: EditorStateParams): MaskEditorState {
  const { view, history, areas, magic, segment, maskExport, operations } = params

  const { tool, toolAccess, radius, hardness, isLoading, versions, isPanMode, apply, cancelGuard } =
    params

  return {
    ...view,
    target: params.target,
    mask: history.mask,
    masks: areas.masks,
    tool,
    toolAccess,
    radius,
    hardness,
    growStep: MASK_GROW_STEP_PX,
    featherStep: MASK_FEATHER_STEP_PX,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    redrawKey: history.redrawKey,
    isApplying: apply.isApplying,
    canApply: apply.canApply,
    hasContent: areas.hasContent,
    isPanMode,
    canExport: maskExport.canExport,
    isLoading,
    versions,
    areas: areas.areas,
    activeAreaId: areas.activeId,
    promptMaxChars: params.promptMaxChars,
    isAreasReady: areas.isReady,
    refUsage: areas.refUsage,
    magic,
    onMagicDone: params.onMagicDone,
    boxPreview: params.boxPreview,
    onBoxPreview: params.onBoxPreview,
    isSegmenting: segment.isSegmenting,
    segmentDownload: segment.download,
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
    onSelectArea: areas.onSelectArea,
    onCreateBrush: areas.onCreateBrush,
    onCreateRect: areas.onCreateRect,
    onUpdateRect: areas.onUpdateRect,
    onMoveArea: areas.onMoveArea,
    onDeleteArea: areas.onDeleteArea,
    onAssignRef: areas.onAssignRef,
    onUnassignRef: areas.onUnassignRef,
    onRemoveReference: areas.onRemoveReference,
    onRemoveRef: areas.onRemoveRef,
    onReplaceRef: areas.onReplaceRef,
    onSetShape: areas.onSetShape,
    onSetPrompt: areas.onSetPrompt,
    onSetVersion: areas.onSetVersion,
    onSegmentPoint: segment.onPoint,
    onSegmentBox: segment.onBox,
    onApply: apply.onApply,
    onCancel: cancelGuard.onCancel,
    onExport: maskExport.onExport,
  }
}
