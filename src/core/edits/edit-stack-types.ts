import { isNil } from 'lodash-es'

export const EDIT_STACK_FILE_NAME = 'stack.json'

/**
 * Row label of the hidden raw model output under a Mask edit.
 */
export const FULL_OUTPUT_LABEL = 'Raw model output'

export const EDIT_VERSION_STATUSES = [
  'pending',
  'running',
  'completed',
  'failed',
  'cancelled',
] as const

export type EditVersionStatus = (typeof EDIT_VERSION_STATUSES)[number]

export interface EditVersionLabelParts {
  number: number
  tool: string
}

/**
 * Display label for one strip row, for example `V3 · Upscale 4x`.
 */
export function formatEditVersionLabel(parts: EditVersionLabelParts): string {
  const { number, tool } = parts

  return `V${number} · ${tool}`
}

export interface EditCoverRefParams {
  recordId: string
  versionId: string

  /** Tells two sounds of the same version apart. Only for players. */
  soundRev?: string
}

/**
 * Media ref that resolves a version through its stack, extension included.
 */
export function editCoverRef(params: EditCoverRefParams): string {
  const { recordId, versionId, soundRev } = params
  const ref = `edits/${recordId}/${versionId}`

  if (isNil(soundRev)) {
    return ref
  }

  return `${ref}?v=${encodeURIComponent(soundRev)}`
}

/**
 * Version id of a cover ref, null for a card without edits.
 */
export function coverRefVersionId(ref: string | null): string | null {
  return ref?.split('/')[2] ?? null
}

/**
 * Tool id of a version a video model made, next to `original` and `mask`.
 */
export const EDIT_VERSION_TOOL_ID = 'edit'

export const EDIT_VERSION_LABEL = 'Edit'
