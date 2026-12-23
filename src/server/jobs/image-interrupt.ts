import 'server-only'

import { INTERRUPT_SENDING_TEXT, MLX_INTERRUPTED_TEXT } from '@/core/provider-errors/app'
import type { ImageRecord } from '@/core/schemas/image-record'
import { isLocalPreset } from '@/core/submit-state'

const INTERRUPT_TEXT = {
  uploading: 'Interrupted while preparing images',
  saving: 'Interrupted while saving images',
} as const

/** Why an image cut off before it was sent has failed. */
export function interruptText(record: ImageRecord): string {
  if (record.submit?.stage === 'sending') {
    return INTERRUPT_SENDING_TEXT
  }

  return INTERRUPT_TEXT.uploading
}

/** A run on this Mac was still computing, not saving. */
export function savingTextOf(record: ImageRecord): string {
  if (isLocalPreset(record.input.presetId)) {
    return MLX_INTERRUPTED_TEXT
  }

  return INTERRUPT_TEXT.saving
}
