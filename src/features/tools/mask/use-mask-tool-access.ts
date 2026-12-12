'use client'

import { useMemo, useState } from 'react'

import { isNonEmptyString } from '@/core/guards'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'

import type { MaskEditorRequest } from './mask-editor-store'
import { type MaskEditorToolAccess, maskEditorToolsFor } from './mask-editor-tools'
import type { MaskEditTool } from './mask-editor-types'

export interface MaskToolAccessState {
  tool: MaskEditTool
  setTool: (tool: MaskEditTool) => void
  toolAccess: MaskEditorToolAccess
}

function presetFor(request: MaskEditorRequest | null): ImagePreset | null {
  if (!isNonEmptyString(request?.presetId)) {
    return null
  }

  return findImagePreset(request.presetId)
}

/**
 * Resolves the model's tool set and keeps the selected tool inside it.
 */
export function useMaskToolAccess(request: MaskEditorRequest | null): MaskToolAccessState {
  const preset = presetFor(request)

  const toolAccess = useMemo(() => {
    return maskEditorToolsFor(preset)
  }, [preset])

  const [tool, setTool] = useState<MaskEditTool>(toolAccess.defaultDrawingTool)
  const resolvedTool = toolAccess.resolveTool(tool)

  return { tool: resolvedTool, setTool, toolAccess }
}
