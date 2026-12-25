import { clamp, isNil } from 'lodash-es'

import type { UploadsById } from '../api/uploads'
import { isNonEmptyString } from '../guards'
import type { VideoEdit } from '../presets/video/edit'
import type { VideoPreset } from '../presets/video/types'
import type { PricingConfig } from '../pricing/types'
import type { GenerationInput } from '../schemas/generation-record'
import type { UploadItem } from '../schemas/upload-item'

interface EditInputParams {
  input: GenerationInput
  uploads: UploadsById
  preset: VideoPreset
}

/**
 * The clip an Edit draft works on, or null when none is picked or its file is gone.
 */
export function editClipOf(input: GenerationInput, uploads: UploadsById): UploadItem | null {
  if (input.tab !== 'edit' || !isNonEmptyString(input.editSource)) {
    return null
  }

  return uploads[input.editSource] ?? null
}

/**
 * Lengths of one edit. The request, the record, the price and the confirmation all read them
 * here, so they cannot disagree.
 */
interface EditTerms {
  billedOutputSec: number
  billedInputSec: number

  /**
   * Whole seconds on the record, sent when the model asks for a length.
   */
  requestedSec: number
}

function clipBillOf(clipSec: number, edit: VideoEdit): number {
  if (edit.billsWholeSeconds) {
    return Math.ceil(clipSec)
  }

  return clipSec
}

interface OutputSecParams {
  clipSec: number
  requestedSec: number
  edit: VideoEdit
}

/**
 * A model that is asked for a length bills that length. The others follow the clip.
 */
function outputSecOf(params: OutputSecParams): number {
  const { clipSec, requestedSec, edit } = params

  if (edit.sendsDuration) {
    return requestedSec
  }

  return clipBillOf(clipSec, edit)
}

export function editTerms(edit: VideoEdit, clipSec: number): EditTerms {
  const { minSec, maxSec } = edit.clip
  const requestedSec = clamp(Math.round(clipSec), Math.ceil(minSec), Math.floor(maxSec))
  const clipBilledSec = clipBillOf(clipSec, edit)
  const billedInputSec = edit.billsInput ? clipBilledSec : 0

  return {
    requestedSec,
    billedOutputSec: outputSecOf({ clipSec, requestedSec, edit }),
    billedInputSec,
  }
}

/**
 * Settles the options an edit does not offer, so the record says what really ran.
 * The length always follows the clip.
 */
export function editInputFor(params: EditInputParams): GenerationInput {
  const { input, uploads, preset } = params
  const clipSec = editClipOf(input, uploads)?.durationSec

  if (isNil(preset.edit) || isNil(clipSec)) {
    return input
  }

  const { hasResolution, hasSeed } = preset.edit
  const resolution = hasResolution ? input.resolution : preset.defaultResolution
  const seed = hasSeed ? input.seed : null

  return {
    ...input,
    duration: editTerms(preset.edit, clipSec).requestedSec,
    aspectRatio: 'auto',
    audio: preset.audio.default,
    quality: preset.defaultQuality,
    resolution,
    seed,
  }
}

/**
 * Pricing of an edit. The clip length sets the bill, so the shortest-run floor of a
 * normal generation does not apply.
 */
export function editPricing(pricing: PricingConfig, edit: VideoEdit): PricingConfig {
  const referenceVideoFactor = edit.billsInput ? 1 : 0

  return { ...pricing, minBillableSec: 0, referenceVideoFactor }
}
