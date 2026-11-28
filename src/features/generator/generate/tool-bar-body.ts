import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { MediaKind } from '@/core/media/media-types'
import type { ToolSource } from '@/core/schemas/tool-record'
import { TOOL_CATALOG, type ToolCatalogEntry } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isVideoToolRole, type TOOL_ENGINES, type ToolRole } from '@/core/tools/tool-types'

const TOOL_INPUT_DEFAULTS: Record<ToolKind, ToolInputs | null> = {
  upscale: { scale: 2 },
  remove_background: { edge: 'soft' },
  clean_up: null,
  restore: { kind: 'faces' },
  blur_background: { strength: 50 },
  smooth_motion: { mode: '2x' },
  mask: null,
}

/**
 * Inputs a bar run starts with before the tool panel changes them.
 * Clean up and Mask need an editor and have none.
 */
export function defaultToolInputs(kind: ToolKind): ToolInputs | null {
  return TOOL_INPUT_DEFAULTS[kind]
}

function roleFor(kind: ToolKind, media: MediaKind): ToolRole {
  const entry: ToolCatalogEntry = TOOL_CATALOG[kind]
  const roles = entry.roles
  const isVideo = media === 'video'

  const role = roles.find((candidate) => {
    return isVideoToolRole(candidate) === isVideo
  })

  if (!isNil(role)) {
    return role
  }

  const [fallback] = roles

  if (isNil(fallback)) {
    throw new Error(`tool ${kind} has no role`)
  }

  return fallback
}

export interface ToolBarRunParams {
  kind: ToolKind
  media: MediaKind
  source: ToolSource
  fromVersionId: string | null
  inputs: ToolInputs
  engine: (typeof TOOL_ENGINES)[number]
}

/**
 * Create body for a prompt-bar tool run. It targets a new history item
 * and keeps the tool and its options for the picker trace.
 */
export function toolBarRunBody(params: ToolBarRunParams): ToolCreateBody {
  const { kind, media, source, fromVersionId, inputs, engine } = params

  return {
    role: roleFor(kind, media),
    engine,
    source,
    fromVersionId,
    inputs,
    origin: { kind: 'tool', tool: kind, options: {} },
    destination: 'new-item',
  }
}
