import { isNil } from 'lodash-es'

import type { UploadsById } from '../api/uploads'
import { isNonEmptyString } from '../guards'
import type { GenerationInput } from '../schemas/generation-record'

/**
 * Reference wording, numbered by input order.
 */
export function missingReferenceText(index: number): string {
  return `Reference ${String(index + 1)} is missing. Relink or remove it.`
}

/**
 * Wording for a missing start or end frame upload.
 */
export function missingFrameText(label: string): string {
  return `${label} is missing. Relink or remove it.`
}

function isGone(uploads: UploadsById, id: string): boolean {
  const upload = uploads[id]

  if (isNil(upload)) {
    return true
  }

  return upload.missing === true
}

interface MissingInputParams {
  input: GenerationInput
  uploads: UploadsById
}

/**
 * Missing upload wording for a video input, or null when all files exist.
 */
export function missingInputText(params: MissingInputParams): string | null {
  const { input, uploads } = params

  const refIndex = input.references.findIndex((id) => {
    return isGone(uploads, id)
  })

  if (refIndex >= 0) {
    return missingReferenceText(refIndex)
  }

  if (isNonEmptyString(input.frames.start) && isGone(uploads, input.frames.start)) {
    return missingFrameText('Start frame')
  }

  if (isNonEmptyString(input.frames.end) && isGone(uploads, input.frames.end)) {
    return missingFrameText('End frame')
  }

  if (isNonEmptyString(input.frames.audio) && isGone(uploads, input.frames.audio)) {
    return missingFrameText('Audio track')
  }

  return null
}
