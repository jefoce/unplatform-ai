import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { type MaskKeyTarget, resolveMaskKey } from '@/core/tools/mask/mask-keys'

import { type MaskOperation } from './mask-editor-operations'
import { MASK_SIZE_STEP_PX, type MaskEditTool } from './mask-editor-types'

interface UseMaskKeysParams {
  isOpen: boolean
  radius: number
  activeAreaId: string | null
  onToolChange: (tool: MaskEditTool) => void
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

export function useMaskKeys(params: UseMaskKeysParams): void {
  const {
    isOpen,
    radius,
    activeAreaId,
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

      event.preventDefault()

      if (isOneOf(['segment', 'brush', 'circle', 'rectangle', 'erase', 'hand'] as const, action)) {
        onToolChange(action)

        return
      }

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

      onOperation('invert')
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
  ])
}
