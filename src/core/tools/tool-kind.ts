export const TOOL_KINDS = [
  'upscale',
  'remove_background',
  'clean_up',
  'restore',
  'blur_background',
  'smooth_motion',
  'depth_map',
  'mask',
] as const

export type ToolKind = (typeof TOOL_KINDS)[number]
