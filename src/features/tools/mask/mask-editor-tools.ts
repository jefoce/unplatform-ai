import { isNil } from 'lodash-es'

import type { ImagePreset } from '@/core/presets/image/types'
import { MASK_CAPABILITY_TOOLS, type MaskCapabilityTool } from '@/core/protocol/upai-masks'

import type { MaskEditTool } from './mask-editor-types'

/**
 * Editor tool to protocol capability. Hand is navigation, never on the wire.
 */
const TOOL_CAPABILITY: Record<MaskEditTool, MaskCapabilityTool | null> = {
  segment: 'segment',
  brush: 'brush',
  circle: 'ellipse',
  rectangle: 'rect',
  erase: 'eraser',
  hand: null,
}

const DRAWING_TOOLS: readonly MaskEditTool[] = ['segment', 'brush', 'circle', 'rectangle']

export interface MaskEditorToolAccess {
  isToolAllowed: (tool: MaskEditTool) => boolean
  resolveTool: (tool: MaskEditTool) => MaskEditTool
  canInvert: boolean
  canRefine: boolean
  defaultDrawingTool: MaskEditTool
}

type MaskToolsPreset = Pick<ImagePreset, 'maskTools'> | null

/**
 * The one decision point for which mask editor tools a model offers.
 * Absent list means every tool, so built-in API presets keep the full toolbar.
 */
export function maskEditorToolsFor(preset: MaskToolsPreset): MaskEditorToolAccess {
  const maskTools = preset?.maskTools
  const isListAbsent = isNil(maskTools)
  const tools = isListAbsent ? MASK_CAPABILITY_TOOLS : maskTools
  const allowed = new Set<MaskCapabilityTool>(tools)

  // Hand is navigation only, so it stays while no protocol tool is withheld.
  const isUnrestricted =
    isListAbsent ||
    MASK_CAPABILITY_TOOLS.every((tool) => {
      return allowed.has(tool)
    })

  const isToolAllowed = (tool: MaskEditTool): boolean => {
    const capability = TOOL_CAPABILITY[tool]

    if (isNil(capability)) {
      return isUnrestricted
    }

    return allowed.has(capability)
  }

  const defaultDrawingTool =
    DRAWING_TOOLS.find((tool) => {
      return isToolAllowed(tool)
    }) ?? 'brush'

  const resolveTool = (tool: MaskEditTool): MaskEditTool => {
    if (isToolAllowed(tool)) {
      return tool
    }

    return defaultDrawingTool
  }

  return {
    isToolAllowed,
    resolveTool,
    canInvert: allowed.has('invert'),
    canRefine: allowed.has('refine'),
    defaultDrawingTool,
  }
}
