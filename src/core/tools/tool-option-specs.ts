import { isEmpty, isNil } from 'lodash-es'

import { DepthMapToolInputSchema } from './depth-map'
import {
  BlurBackgroundToolInputSchema,
  RemoveBackgroundToolInputSchema,
  RestoreToolInputSchema,
  SmoothMotionToolInputSchema,
  type ToolInputs,
  UpscaleToolInputSchema,
} from './tool-inputs'
import type { ToolKind } from './tool-kind'
import {
  DEPTH_DETAIL_SPEC,
  DEPTH_INVERT_SPEC,
  EDGE_SPEC,
  RESTORE_KIND_SPEC,
  SCALE_SPEC,
  SMOOTH_MODE_SPEC,
} from './tool-option-choice-specs'
import { FOCUS_SPEC, STRENGTH_SPEC } from './tool-option-number-specs'
import type { ToolOptionSpec } from './tool-option-spec-types'
import type { ToolAvailabilityEntry } from './tool-types'

const TOOL_OPTION_SPECS = {
  upscale: [SCALE_SPEC],
  remove_background: [EDGE_SPEC],
  clean_up: [],
  restore: [RESTORE_KIND_SPEC],
  blur_background: [STRENGTH_SPEC, FOCUS_SPEC],
  smooth_motion: [SMOOTH_MODE_SPEC],
  depth_map: [DEPTH_DETAIL_SPEC, DEPTH_INVERT_SPEC],
  grade: [],
  mask: [],
} satisfies Record<ToolKind, readonly ToolOptionSpec[]>

export function toolOptionSpecs(kind: ToolKind): readonly ToolOptionSpec[] {
  return TOOL_OPTION_SPECS[kind]
}

export function toolOptionShortName(name: string): string {
  const parts = name.split('.')
  const last = parts.at(-1)

  return last ?? name
}

export function toolEngineKey(source: ToolAvailabilityEntry | null): string {
  if (isNil(source)) {
    return 'builtin'
  }

  return `${source.engine}:${source.endpointId ?? ''}:${source.modelId}`
}

export function toolDefaultInputs(kind: ToolKind): ToolInputs | null {
  const specs = toolOptionSpecs(kind)

  if (isEmpty(specs)) {
    return null
  }

  let inputs: Record<string, unknown> = {}

  for (const spec of specs) {
    if (spec.kind === 'choice') {
      inputs = { ...inputs, ...spec.inputPatch(spec.defaultValue) }

      continue
    }

    if (!isNil(spec.defaultValue)) {
      inputs = { ...inputs, ...spec.inputPatch(spec.defaultValue) }
    }
  }

  const parsed = schemaForToolKind(kind).safeParse(inputs)

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

function schemaForToolKind(kind: ToolKind) {
  if (kind === 'upscale') {
    return UpscaleToolInputSchema
  }

  if (kind === 'restore') {
    return RestoreToolInputSchema
  }

  if (kind === 'smooth_motion') {
    return SmoothMotionToolInputSchema
  }

  if (kind === 'remove_background') {
    return RemoveBackgroundToolInputSchema
  }

  if (kind === 'blur_background') {
    return BlurBackgroundToolInputSchema
  }

  return DepthMapToolInputSchema
}
