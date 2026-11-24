import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { EditStack, EditVersion } from '../schemas/edit-stack'

export const TOOL_KINDS = [
  'upscale',
  'remove_background',
  'clean_up',
  'restore',
  'blur_background',
  'smooth_motion',
  'mask',
] as const

export type ToolKind = (typeof TOOL_KINDS)[number]

export interface ToolAvailabilityState {
  enabled: boolean
  reason: string | null
}

export type ToolAvailability = Record<ToolKind, ToolAvailabilityState>

interface ToolAvailabilityParams {
  stack: EditStack
  versionId: string | null
  isVideo: boolean
}

const IMAGE_TOOL_KINDS: readonly ToolKind[] = [
  'upscale',
  'remove_background',
  'clean_up',
  'restore',
  'blur_background',
  'mask',
]

const VIDEO_TOOL_KINDS: readonly ToolKind[] = ['upscale', 'remove_background', 'smooth_motion']

const TOOL_KINDS_BY_MEDIA: Record<'image' | 'video', readonly ToolKind[]> = {
  image: IMAGE_TOOL_KINDS,
  video: VIDEO_TOOL_KINDS,
}

const UNSUPPORTED_REASON = {
  image: 'Not available for images',
  video: 'Not available for videos',
} satisfies Record<'image' | 'video', string>

const ANCESTRY_REASON: Partial<Record<ToolKind, string>> = {
  upscale: 'Already upscaled',
  remove_background: 'Background already removed',
  blur_background: 'Background already blurred',
  smooth_motion: 'Motion already smoothed',
}

interface LabelToolKind {
  prefix: string
  kind: ToolKind
}

const LABEL_TOOL_KINDS: readonly LabelToolKind[] = [
  { prefix: 'Upscale', kind: 'upscale' },
  { prefix: 'Remove background', kind: 'remove_background' },
  { prefix: 'Blur background', kind: 'blur_background' },
  { prefix: 'Smooth motion', kind: 'smooth_motion' },
  { prefix: 'Clean up', kind: 'clean_up' },
  { prefix: 'Restore', kind: 'restore' },
  { prefix: 'Mask edit', kind: 'mask' },
]

function versionKind(version: EditVersion): ToolKind | null {
  if (isOneOf(TOOL_KINDS, version.toolId)) {
    return version.toolId
  }

  const byLabel = LABEL_TOOL_KINDS.find((entry) => {
    return version.label.startsWith(entry.prefix)
  })

  return byLabel?.kind ?? null
}

function ancestorKinds(params: ToolAvailabilityParams): Set<ToolKind> {
  const { stack, versionId } = params

  const byId = new Map(
    stack.versions.map((version) => {
      return [version.id, version]
    }),
  )

  const kinds = new Set<ToolKind>()
  const seen = new Set<string>()
  let current = byId.get(versionId ?? stack.coverId)

  while (!isNil(current) && !seen.has(current.id)) {
    seen.add(current.id)

    const kind = versionKind(current)

    if (!isNil(kind)) {
      kinds.add(kind)
    }

    if (isNil(current.parentId)) {
      current = undefined
      continue
    }

    current = byId.get(current.parentId)
  }

  return kinds
}

function disabledReason(kind: ToolKind, kinds: Set<ToolKind>): string | null {
  if (kind === 'blur_background' && kinds.has('remove_background')) {
    return ANCESTRY_REASON.remove_background ?? null
  }

  if (!kinds.has(kind)) {
    return null
  }

  return ANCESTRY_REASON[kind] ?? null
}

interface AvailabilityContext {
  kinds: Set<ToolKind>
  media: 'image' | 'video'
}

function stateFor(kind: ToolKind, context: AvailabilityContext): ToolAvailabilityState {
  const { kinds, media } = context
  const isSupported = TOOL_KINDS_BY_MEDIA[media].includes(kind)

  if (!isSupported) {
    return { enabled: false, reason: UNSUPPORTED_REASON[media] }
  }

  const reason = disabledReason(kind, kinds)

  return { enabled: isNil(reason), reason }
}

/**
 * Tool state for one edit version, from the version and every parent to the original.
 */
export function toolAvailability(params: ToolAvailabilityParams): ToolAvailability {
  const { isVideo } = params
  const kinds = ancestorKinds(params)
  const media = isVideo ? 'video' : 'image'
  const context: AvailabilityContext = { kinds, media }

  return {
    upscale: stateFor('upscale', context),
    remove_background: stateFor('remove_background', context),
    clean_up: stateFor('clean_up', context),
    restore: stateFor('restore', context),
    blur_background: stateFor('blur_background', context),
    smooth_motion: stateFor('smooth_motion', context),
    mask: stateFor('mask', context),
  }
}
