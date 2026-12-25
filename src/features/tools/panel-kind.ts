import type { ToolKind } from '@/core/tools/tool-kind'

/** Panel for voice, music and effects. It changes a file in place, so it is no tool that makes a version. */
export const SOUND_PANEL = 'sound'

export type PanelKind = ToolKind | typeof SOUND_PANEL
