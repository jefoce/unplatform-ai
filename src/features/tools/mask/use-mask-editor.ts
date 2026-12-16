'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ToolBox } from '@/core/tools/tool-inputs'
import { isEditorPortalTarget } from '@/lib/events'

import type { MaskMagicOutlineState } from './mask-area-model'
import { deleteAreaById } from './mask-delete-layer'
import { editorStateOf, type MaskEditorState, maskViewOf } from './mask-editor-state'
import { closeMaskEditor, type MaskEditorRequest } from './mask-editor-store'
import { type MaskEditorMode, type MaskEditTool } from './mask-editor-types'
import { useIsMaskTextOpen } from './mask-text-lock-store'
import { useMaskApply } from './use-mask-apply'
import { type MaskAreasState, useMaskAreas } from './use-mask-areas'
import { useMaskCancelGuard } from './use-mask-cancel-guard'
import { restoreMaskEditorRefs } from './use-mask-editor-refs'
import { useMaskEditorSettings } from './use-mask-editor-settings'
import { useMaskExport } from './use-mask-export'
import { useMaskHistory } from './use-mask-history'
import { useMaskKeys } from './use-mask-keys'
import { useMaskOperations } from './use-mask-operations'
import { useMaskSegment } from './use-mask-segment'
import { type MaskEditorTarget, useMaskTarget } from './use-mask-target'
import { useMaskToolAccess } from './use-mask-tool-access'

function maskEditorPreset(request: MaskEditorRequest | null): ImagePreset | null {
  if (isNil(request?.presetId)) {
    return null
  }

  return findImagePreset(request.presetId) ?? null
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toUpperCase()

  return target.isContentEditable || tagName === 'INPUT' || tagName === 'TEXTAREA'
}

/**
 * Tracks Space as a temporary hand tool while the editor is open.
 */
interface SpacePanState {
  isSpaceDown: boolean
  isTextOpen: boolean
}

function useSpacePan(isOpen: boolean): SpacePanState {
  const [isSpaceDown, setIsSpaceDown] = useState(false)
  const isTextOpen = useIsMaskTextOpen()

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handleDown = (event: KeyboardEvent) => {
      if (
        event.code !== 'Space' ||
        isTextOpen ||
        isTypingTarget(event.target) ||
        isEditorPortalTarget(event.target)
      ) {
        return
      }

      event.preventDefault()
      setIsSpaceDown(true)
    }

    const handleUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setIsSpaceDown(false)
      }
    }

    window.addEventListener('keydown', handleDown)
    window.addEventListener('keyup', handleUp)

    return () => {
      window.removeEventListener('keydown', handleDown)
      window.removeEventListener('keyup', handleUp)
      setIsSpaceDown(false)
    }
  }, [isOpen, isTextOpen])

  return { isSpaceDown, isTextOpen }
}

interface ToolSelectParams {
  setTool: (tool: MaskEditTool) => void
  activeId: string | null
  onCreateBrush: () => void
}

function toolSelector(params: ToolSelectParams): (tool: MaskEditTool) => void {
  const { setTool, activeId, onCreateBrush } = params

  return (next) => {
    setTool(next)

    const isAreaTool =
      next === 'brush' || next === 'segment' || next === 'circle' || next === 'rectangle'

    if (isAreaTool && isNil(activeId)) {
      onCreateBrush()
    }
  }
}

interface MagicCommitParams {
  commit: (mask: Uint8Array) => void
  setMagic: (magic: MaskMagicOutlineState) => void
}

function magicCommitter(params: MagicCommitParams): (mask: Uint8Array) => void {
  const { commit, setMagic } = params

  return (mask) => {
    commit(mask)
    setMagic({ mask, key: Date.now() })
  }
}

function allowedTool(mode: MaskEditorMode, tool: MaskEditTool): MaskEditTool {
  if (mode === 'clean-up' && tool === 'segment') {
    return 'brush'
  }

  return tool
}

interface UseMaskCommitParams {
  request: MaskEditorRequest | null
  target: MaskEditorTarget | null
  areas: MaskAreasState
  activeMask: Uint8Array | null
}

/**
 * Wires apply and cancel together so Escape aborts a running apply.
 */
function useMaskCommit(params: UseMaskCommitParams) {
  const { request, target, areas, activeMask } = params
  const apply = useMaskApply({ target, areas, activeMask, save: areas.save })

  const cancelGuard = useMaskCancelGuard({
    isOpen: !isNil(request),
    isApplying: apply.isApplying,
    areas,
    activeMask,
    onCancelApply: apply.onCancelApply,
    onClose: closeMaskEditor,
    onRestoreRefs: () => {
      restoreMaskEditorRefs(request)
    },
  })

  return { apply, cancelGuard }
}

/**
 * Full-resolution mask state, undo, keys, segment prompts and the apply request.
 */
export function useMaskEditor(request: MaskEditorRequest | null): MaskEditorState {
  const { target, size, versions, isLoading } = useMaskTarget(request)
  const history = useMaskHistory(size ?? { width: 0, height: 0 })
  const preset = maskEditorPreset(request)
  const areas = useMaskAreas({ target, size, history, preset })

  const [magic, setMagic] = useState<MaskMagicOutlineState | null>(null)
  const [boxPreview, setBoxPreview] = useState<ToolBox | null>(null)
  const { tool, setTool, toolAccess } = useMaskToolAccess(request)

  const segment = useMaskSegment({
    target,
    width: target?.width ?? 0,
    height: target?.height ?? 0,
    activeKey: areas.activeId,
    onMask: magicCommitter({ commit: history.commit, setMagic }),
  })

  const maskExport = useMaskExport({
    target,
    mask: history.mask,
    hasContent: areas.hasContent,
  })

  const operations = useMaskOperations({ history, target, activeAreaId: areas.activeId })
  const { isSpaceDown, isTextOpen } = useSpacePan(!isNil(request))
  const activeTool = allowedTool(maskViewOf(target).mode, tool)

  const { radius, hardness, onRadiusChange, onHardnessChange, onSelectVersion } =
    useMaskEditorSettings(request)

  const { apply, cancelGuard } = useMaskCommit({
    request,
    target,
    areas,
    activeMask: history.mask,
  })

  useMaskKeys({
    isOpen: !isNil(request),
    radius,
    activeAreaId: areas.activeId,
    toolAccess,
    onToolChange: setTool,
    onOperation: operations.onOperation,
    onRadiusChange,
    onUndo: history.undo,
    onRedo: history.redo,
    onDeleteArea: (id) => {
      deleteAreaById({ areas, id })
    },
  })

  const selectTool = toolSelector({
    setTool,
    activeId: areas.activeId,
    onCreateBrush: areas.onCreateBrush,
  })

  return editorStateOf({
    view: maskViewOf(target),
    target,
    history,
    areas,
    magic,
    onMagicDone: () => {
      setMagic(null)
    },
    boxPreview,
    onBoxPreview: setBoxPreview,
    segment,
    maskExport,
    operations,
    tool: activeTool,
    toolAccess,
    radius,
    hardness,
    isLoading,
    versions,
    promptMaxChars: preset?.promptMaxChars ?? null,
    isPanMode: !isTextOpen && (activeTool === 'hand' || isSpaceDown),
    apply,
    cancelGuard,
    onToolChange: selectTool,
    onRadiusChange,
    onHardnessChange,
    onSelectVersion,
  })
}
