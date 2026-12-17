import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { type MaskKeyAction, type MaskKeyTarget, resolveMaskKey } from '@/core/tools/mask/mask-keys'
import { isEditorPortalTarget } from '@/lib/events'

import { type MaskOperation } from './mask-editor-operations'
import type { MaskEditorToolAccess } from './mask-editor-tools'
import { MASK_SIZE_STEP_PX, type MaskEditTool } from './mask-editor-types'

const MASK_KEY_TOOLS = ['segment', 'brush', 'circle', 'rectangle', 'erase', 'hand'] as const

interface UseMaskKeysParams {
  isOpen: boolean
  radius: number
  activeAreaId: string | null
  toolAccess: MaskEditorToolAccess
  onToolChange: (tool: MaskEditTool) => void
  onOperation: (operation: MaskOperation) => void
  onRadiusChange: (radius: number) => void
  onUndo: () => void
  onRedo: () => void
  onDeleteArea: (id: string) => void
}

interface MaskCommandParams {
  action: MaskKeyAction
  canInvert: boolean
  radius: number
  activeAreaId: string | null
  onOperation: (operation: MaskOperation) => void
  onRadiusChange: (radius: number) => void
  onUndo: () => void
  onRedo: () => void
  onDeleteArea: (id: string) => void
}

function targetOfEvent(target: EventTarget | null): MaskKeyTarget {
  if (target instanceof HTMLElement) {
    return { tagName: target.tagName, isContentEditable: target.isContentEditable }
  }

  return { tagName: '', isContentEditable: false }
}

function runMaskCommand(params: MaskCommandParams): void {
  const { action, canInvert, radius, activeAreaId } = params
  const { onOperation, onRadiusChange, onUndo, onRedo, onDeleteArea } = params

  if (action === 'size-down') {
    onRadiusChange(radius - MASK_SIZE_STEP_PX)

    return
  }

  if (action === 'size-up') {
    onRadiusChange(radius + MASK_SIZE_STEP_PX)

    return
  }

  if (action === 'undo') {
    onUndo()

    return
  }

  if (action === 'redo') {
    onRedo()

    return
  }

  if (action === 'delete') {
    if (!isNil(activeAreaId)) {
      onDeleteArea(activeAreaId)
    }

    return
  }

  if (canInvert) {
    onOperation('invert')
  }
}

export function useMaskKeys(params: UseMaskKeysParams): void {
  const {
    isOpen,
    radius,
    activeAreaId,
    toolAccess,
    onToolChange,
    onOperation,
    onRadiusChange,
    onUndo,
    onRedo,
    onDeleteArea,
  } = params

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditorPortalTarget(event.target)) {
        return
      }

      const action = resolveMaskKey({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        target: targetOfEvent(event.target),
      })

      if (isNil(action)) {
        return
      }

      if (isOneOf(MASK_KEY_TOOLS, action)) {
        if (!toolAccess.isToolAllowed(action)) {
          return
        }

        event.preventDefault()
        onToolChange(action)

        return
      }

      event.preventDefault()

      runMaskCommand({
        action,
        canInvert: toolAccess.canInvert,
        radius,
        activeAreaId,
        onOperation,
        onRadiusChange,
        onUndo,
        onRedo,
        onDeleteArea,
      })
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    activeAreaId,
    isOpen,
    onDeleteArea,
    onOperation,
    onRadiusChange,
    onRedo,
    onToolChange,
    onUndo,
    radius,
    toolAccess,
  ])
}
