import { isNil } from 'lodash-es'

import type { ToolKind } from '../edits/tool-availability'
import type { MediaKind } from '../media/media-types'
import type { UpaiToolOption } from '../protocol/upai-tools'
import type { ToolRole } from './tool-types'

interface ToolCatalogEntry {
  label: string
  verb: string
  media: MediaKind
  roles: ToolRole[]
  models: string[]
  options: UpaiToolOption[]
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
    return role
  }

  return TOOL_CATALOG[kind].label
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
    return role.endsWith('_video')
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
    verb: 'Upscale',
    media: 'image',
    roles: ['upscale', 'upscale_video'],
    models: ['realesr-anime6b', 'realesr-x4v3'],
    options: [{ name: 'scale', kind: 'choice', label: 'Target', choices: ['x2', 'x4'] }],
  },
  remove_background: {
    label: 'Remove background',
    verb: 'Remove background',
    media: 'image',
    roles: ['remove_background', 'remove_background_video'],
    models: ['birefnet-lite', 'isnet-general-use', 'u2net'],
    options: [
      { name: 'edge', kind: 'choice', label: 'Edge', choices: ['soft', 'hard'], default: 'soft' },
    ],
  },
  clean_up: {
    label: 'Clean up',
    verb: 'Clean up',
    media: 'image',
    roles: ['clean_up'],
    models: ['lama-fp32', 'migan-512'],
    options: [
      {
        name: 'engine',
        kind: 'choice',
        label: 'Engine',
        choices: ['fast', 'quality'],
        default: 'fast',
      },
    ],
  },
  restore: {
    label: 'Restore',
    verb: 'Restore',
    media: 'image',
    roles: ['restore'],
    models: ['ddcolor-tiny', 'gfpgan-1-4', 'nafnet-sidd', 'yunet'],
    options: [
      {
        name: 'kind',
        kind: 'choice',
        label: 'Restore',
        choices: ['faces', 'denoise', 'colorize'],
        default: 'faces',
      },
    ],
  },
  blur_background: {
    label: 'Blur background',
    verb: 'Blur background',
    media: 'image',
    roles: ['blur_background'],
    models: ['depth-anything-3-small'],
    options: [
      { name: 'strength', kind: 'number', label: 'Strength', min: 0, max: 100, default: 50 },
    ],
  },
  smooth_motion: {
    label: 'Smooth motion',
    verb: 'Smooth motion',
    media: 'video',
    roles: ['smooth_motion'],
    models: ['rife-4'],
    options: [
      {
        name: 'mode',
        kind: 'choice',
        label: 'Speed',
        choices: ['2x', '4x', 'slow'],
        default: '2x',
      },
    ],
  },
  mask: {
    label: 'Mask edit',
    verb: 'Mask',
    media: 'image',
    roles: ['mask_apply', 'inpaint'],
    models: ['sam2-tiny', 'sam2-base', 'lama-fp32'],
    options: [],
  },
} satisfies ToolCatalog
