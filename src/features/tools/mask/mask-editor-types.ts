export const MASK_SIZE_STEP_PX = 2

export const MASK_EDIT_TOOLS = ['segment', 'brush', 'circle', 'rectangle', 'erase', 'hand'] as const

export type MaskEditTool = (typeof MASK_EDIT_TOOLS)[number]

export type MaskEditorMode = 'mask' | 'clean-up'
