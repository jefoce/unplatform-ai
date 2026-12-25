import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { MediaKind } from '../media/media-types'
import type { ToolInputs } from './tool-inputs'
import type { ToolKind } from './tool-kind'
import { isVideoToolRole, type ToolRole } from './tool-types'

export interface ToolCatalogEntry {
  label: string
  verb: string
  media: MediaKind
  roles: ToolRole[]
  icon?: ReactNode
  description: string
}

export type ToolCatalog = Record<ToolKind, ToolCatalogEntry>

/**
 * Tool kind that owns one role.
 */
export function toolKindForRole(role: ToolRole): ToolKind | null {
  const catalog: ToolCatalog = TOOL_CATALOG

  for (const kind of Object.keys(catalog) as ToolKind[]) {
    if (catalog[kind].roles.includes(role)) {
      return kind
    }
  }

  return null
}

/**
 * Display label of the tool behind one role.
 */
export function toolLabelForRole(role: ToolRole): string {
  const kind = toolKindForRole(role)

  if (isNil(kind)) {
    if (role === 'unknown') {
      return 'Tool'
    }

    return role
  }

  return TOOL_CATALOG[kind].label
}

/**
 * Card label for one tool run, including the upscale scale.
 * The placeholder and the saved record both use it.
 */
export function toolRunLabel(role: ToolRole, inputs: ToolInputs): string {
  const kind = toolKindForRole(role)

  if (kind === 'upscale' && 'scale' in inputs) {
    return `${TOOL_CATALOG.upscale.verb} ${String(inputs.scale)}x`
  }

  return toolLabelForRole(role)
}

type ToolMedia = 'image' | 'video'

/**
 * True when one tool runs on the given media, through its main kind or a video role.
 */
export function isToolKindForMedia(kind: ToolKind, media: ToolMedia): boolean {
  const entry = TOOL_CATALOG[kind]

  if (entry.media === media) {
    return true
  }

  if (media !== 'video') {
    return false
  }

  return entry.roles.some((role) => {
    return isVideoToolRole(role)
  })
}

/**
 * Every tool kind for one media, in catalog order.
 */
export function toolKindsForMedia(media: ToolMedia): ToolKind[] {
  const kinds = Object.keys(TOOL_CATALOG) as ToolKind[]

  return kinds.filter((kind) => {
    return isToolKindForMedia(kind, media)
  })
}

/**
 * Display and protocol data for every tool kind.
 * Availability reads the label and the server runs read the verb.
 */
export const TOOL_CATALOG = {
  upscale: {
    label: 'Upscale',
    description: 'Enlarge an image or video.',
    verb: 'Upscale',
    media: 'image',
    roles: ['upscale', 'upscale_video'],
  },
  remove_background: {
    label: 'Remove background',
    description: 'Cut the subject out of its background.',
    verb: 'Remove background',
    media: 'image',
    roles: ['remove_background', 'remove_background_video'],
  },
  clean_up: {
    label: 'Clean up',
    description: 'Erase distractions with a brush.',
    verb: 'Clean up',
    media: 'image',
    roles: ['clean_up'],
  },
  restore: {
    label: 'Restore',
    description: 'Repair and sharpen faces.',
    verb: 'Restore',
    media: 'image',
    roles: ['restore', 'restore_video'],
  },
  blur_background: {
    label: 'Blur background',
    description: 'Soften the background behind the subject.',
    verb: 'Blur background',
    media: 'image',
    roles: ['blur_background'],
  },
  smooth_motion: {
    label: 'Smooth motion',
    description: 'Interpolate frames into smoother motion.',
    verb: 'Smooth motion',
    media: 'video',
    roles: ['smooth_motion'],
  },
  depth_map: {
    label: 'Depth map',
    description: 'Turn the subject distance into a grayscale map.',
    verb: 'Depth map',
    media: 'image',
    roles: ['depth_map', 'depth_map_video'],
  },
  grade: {
    label: 'Adjust',
    description: 'Give it a look with color, light and film sliders.',
    verb: 'Adjust',
    media: 'image',
    roles: ['grade', 'grade_video'],
  },
  mask: {
    label: 'Mask edit',
    description: 'Edit one masked region with a prompt.',
    verb: 'Mask',
    media: 'image',
    roles: ['mask_apply', 'inpaint'],
  },
} satisfies ToolCatalog
