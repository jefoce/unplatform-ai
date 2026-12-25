/** Button group under the stage, the same shell as the mask toolbar. */
export const TOOL_GROUP_CLASSES = 'flex items-center gap-1 rounded-control glass-control p-0.5'

/** Icon button inside a group. Its corners run parallel to the frame of the group. */
export const GROUP_BUTTON_CLASSES = 'w-8 rounded-control-inner px-0'

/** Panel frame of the right column and the timeline. */
export const EDITOR_PANEL_CLASSES =
  'rounded-control border border-line bg-surface-2 overflow-hidden min-h-0'

/** First row of the player and of the panel. The same height, so both line up. */
export const EDITOR_BAR_CLASSES = '-mt-px grid h-12 shrink-0 items-center px-2'

export const SECTION_TITLE_CLASSES = 'text-xs font-semibold text-fg'

/** Corner handles of a frame on the player, as shares of its size. */
export const STAGE_CORNERS = [
  { id: 'nw', x: 0, y: 0, cursor: 'cursor-nwse-resize' },
  { id: 'ne', x: 1, y: 0, cursor: 'cursor-nesw-resize' },
  { id: 'sw', x: 0, y: 1, cursor: 'cursor-nesw-resize' },
  { id: 'se', x: 1, y: 1, cursor: 'cursor-nwse-resize' },
] as const
