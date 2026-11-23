'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { maskHasContent } from '@/core/tools/mask/masks'

import { editorStateOf, type MaskEditorState, maskViewOf } from './mask-editor-state'
import type { MaskEditorRequest } from './mask-editor-store'
import { type MaskEditTool } from './mask-editor-types'
import { useMaskApply } from './use-mask-apply'
import { useMaskEditorSettings } from './use-mask-editor-settings'
import { useMaskExport } from './use-mask-export'
import { useMaskHistory } from './use-mask-history'
import { useMaskKeys } from './use-mask-keys'
import { useMaskOperations } from './use-mask-operations'
import { useMaskSegment } from './use-mask-segment'
import { useMaskSet } from './use-mask-set'
import { useMaskTarget } from './use-mask-target'
import { useRunWith } from './use-run-with'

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
function useSpacePan(isOpen: boolean): boolean {
  const [isSpaceDown, setIsSpaceDown] = useState(false)

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handleDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isTypingTarget(event.target)) {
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
  }, [isOpen])

  return isSpaceDown
}

/**
 * Full-resolution mask state, undo, keys, segment prompts and the apply request.
 */
export function useMaskEditor(request: MaskEditorRequest | null): MaskEditorState {
  const { target, size, versions, isLoading } = useMaskTarget(request)
  const history = useMaskHistory(size ?? { width: 0, height: 0 })
  const maskSet = useMaskSet({ target, size, history })

  const segment = useMaskSegment({
    target,
    width: target?.width ?? 0,
    height: target?.height ?? 0,
    activeId: maskSet.activeId,
    onMask: history.commit,
  })

  const runWith = useRunWith({ target, hasMasks: maskSet.hasContent })

  const maskExport = useMaskExport({
    target,
    mask: history.mask,
    hasContent: maskSet.hasContent,
  })

  const operations = useMaskOperations({ history, target })
  const [tool, setTool] = useState<MaskEditTool>('brush')
  const isSpaceDown = useSpacePan(!isNil(request))
  const view = maskViewOf(target)

  const { radius, hardness, onRadiusChange, onHardnessChange, onSelectVersion } =
    useMaskEditorSettings(request)

  const apply = useMaskApply({
    target,
    masks: maskSet.masks,
    hasContent: maskSet.hasContent || maskHasContent(history.mask),
    save: maskSet.save,
  })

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
    maskExport,
    runWith,
    operations,
    tool,
    radius,
    hardness,
    isLoading,
    versions,
    isPanMode: tool === 'hand' || isSpaceDown,
    apply,
    onToolChange: setTool,
    onRadiusChange,
    onHardnessChange,
    onSelectVersion,
  })
}
