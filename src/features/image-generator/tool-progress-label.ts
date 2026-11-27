import type { ToolKind } from '@/core/tools/tool-kind'

const PROGRESS_LABELS: Record<ToolKind, string> = {
  upscale: 'Upscaling',
  remove_background: 'Removing background',
  clean_up: 'Cleaning up',
  restore: 'Restoring',
  blur_background: 'Blurring background',
  smooth_motion: 'Smoothing motion',
  mask: 'Masking',
}

/**
 * Gerund shown beside a tool run percent in the bar status.
 */
export function toolProgressLabel(kind: ToolKind): string {
  return PROGRESS_LABELS[kind]
}
