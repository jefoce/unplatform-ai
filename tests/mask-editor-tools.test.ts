import { describe, expect, it } from 'vitest'

import { MASK_CAPABILITY_TOOLS, type MaskCapabilityTool } from '../src/core/protocol/upai-masks'
import { maskEditorToolsFor } from '../src/features/tools/mask/mask-editor-tools'
import { MASK_EDIT_TOOLS } from '../src/features/tools/mask/mask-editor-types'

function presetWith(maskTools?: readonly MaskCapabilityTool[]) {
  return { maskTools }
}

describe('maskEditorToolsFor', () => {
  it('allows every tool when the feature is absent', () => {
    const access = maskEditorToolsFor(presetWith(undefined))

    for (const tool of MASK_EDIT_TOOLS) {
      expect(access.isToolAllowed(tool), tool).toBe(true)
    }

    expect(access.canInvert).toBe(true)
    expect(access.canRefine).toBe(true)
    expect(access.defaultDrawingTool).toBe('segment')
  })

  it('allows every tool when the preset is null', () => {
    const access = maskEditorToolsFor(null)

    for (const tool of MASK_EDIT_TOOLS) {
      expect(access.isToolAllowed(tool), tool).toBe(true)
    }

    expect(access.canInvert).toBe(true)
    expect(access.canRefine).toBe(true)
  })

  it('allows every tool when the list carries all of them', () => {
    const access = maskEditorToolsFor(presetWith(MASK_CAPABILITY_TOOLS))

    for (const tool of MASK_EDIT_TOOLS) {
      expect(access.isToolAllowed(tool), tool).toBe(true)
    }

    expect(access.canInvert).toBe(true)
    expect(access.canRefine).toBe(true)
  })

  it('restricts the toolbar to brush and eraser', () => {
    const access = maskEditorToolsFor(presetWith(['brush', 'eraser']))

    expect(access.isToolAllowed('brush')).toBe(true)
    expect(access.isToolAllowed('erase')).toBe(true)
    expect(access.isToolAllowed('segment')).toBe(false)
    expect(access.isToolAllowed('circle')).toBe(false)
    expect(access.isToolAllowed('rectangle')).toBe(false)
    expect(access.isToolAllowed('hand')).toBe(false)
    expect(access.canInvert).toBe(false)
    expect(access.canRefine).toBe(false)
    expect(access.defaultDrawingTool).toBe('brush')
  })

  it('drops the segment tool when the model does not declare it', () => {
    const access = maskEditorToolsFor(presetWith(['brush', 'ellipse', 'rect', 'eraser']))

    expect(access.isToolAllowed('segment')).toBe(false)
    expect(access.isToolAllowed('brush')).toBe(true)
    expect(access.defaultDrawingTool).toBe('brush')
  })
})
