'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { editorStateOf, type MaskEditorState, maskViewOf } from './mask-editor-state'
import type { MaskEditorRequest } from './mask-editor-store'
import { type MaskEditTool } from './mask-editor-types'
import { useMaskCutout } from './use-mask-cutout'
import { useMaskEditorSettings } from './use-mask-editor-settings'
import { useMaskExport } from './use-mask-export'
import { useMaskGenerate } from './use-mask-generate'
import { useMaskHistory } from './use-mask-history'
import { useMaskKeys } from './use-mask-keys'
import { useMaskOperations } from './use-mask-operations'
import { useMaskSegment } from './use-mask-segment'
import { useMaskSet } from './use-mask-set'
import { useMaskTarget } from './use-mask-target'
import { useRunWith } from './use-run-with'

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
  const view = maskViewOf(target)

  const { radius, hardness, onRadiusChange, onHardnessChange, onSelectVersion } =
    useMaskEditorSettings(request)

  const generate = useMaskGenerate({
    request,
    target,
    masks: maskSet.masks,
    hasContent: maskSet.hasContent,
  })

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
    isGeneratorMode: generate.isGeneratorMode,
    generateReason: generate.generateReason,
    canGenerate: generate.canGenerate,
    isGenerating: generate.isGenerating,
    onGenerate: generate.onGenerate,
    onToolChange: setTool,
    onRadiusChange,
    onHardnessChange,
    onSelectVersion,
    onCutout,
  })
}
