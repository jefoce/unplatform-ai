import { compact, isEmpty, isNil } from 'lodash-es'

import type { UploadsById } from '../api/uploads'
import { isNonEmptyString } from '../guards'
import { EDIT_NEEDS_REMOTE, editClipTransport, type VideoEdit } from '../presets/video/edit'
import type { VideoPreset } from '../presets/video/types'
import type { GenerationInput } from '../schemas/generation-record'
import type { UploadItem } from '../schemas/upload-item'
import { editShapeReason } from '../video-edit/clip-format'
import { editClipOf } from '../video-edit/edit-input'
import type { RuleResult, ValidateWithContextParams } from './common'
import { emptyReasons, firstError, type VideoInputDetails } from './video-details'
import { validateLimits, validatePrompt } from './video-rules'

const BYTES_PER_MB = 1024 * 1024

export const EDIT_NEEDS_CLIP = 'Add a video to edit'

interface EditValidation {
  clip: RuleResult
  references: RuleResult
  limits: RuleResult
}

function resultOf(errors: string[]): RuleResult {
  return { errors, warnings: [] }
}

function secondsText(value: number): string {
  return `${String(Math.round(value * 10) / 10)}s`
}

function lengthErrors(clip: UploadItem, edit: VideoEdit): string[] {
  const { minSec, maxSec } = edit.clip

  if (isNil(clip.durationSec)) {
    return ['The length of this video could not be read']
  }

  if (clip.durationSec > maxSec) {
    return [
      `This model edits up to ${secondsText(maxSec)}. Your clip is ${secondsText(clip.durationSec)}.`,
    ]
  }

  if (clip.durationSec < minSec) {
    return [
      `This model needs at least ${secondsText(minSec)}. Your clip is ${secondsText(clip.durationSec)}.`,
    ]
  }

  return []
}

function sizeErrors(clip: UploadItem, edit: VideoEdit): string[] {
  const errors: string[] = []
  const { maxBytes, minSidePx } = edit.clip

  if (clip.sizeBytes > maxBytes) {
    const size = Math.ceil(clip.sizeBytes / BYTES_PER_MB)
    const limit = Math.floor(maxBytes / BYTES_PER_MB)

    errors.push(`This model takes clips up to ${limit} MB. Your clip is ${size} MB.`)
  }

  if (!isNil(clip.width) && !isNil(clip.height) && Math.min(clip.width, clip.height) < minSidePx) {
    errors.push(`Each side of the clip must be at least ${minSidePx} px`)
  }

  if (!isNil(clip.width) && !isNil(clip.height)) {
    const shape = editShapeReason({ width: clip.width, height: clip.height }, edit.format)

    errors.push(...compact([shape]))
  }

  return errors
}

function clipErrors(params: ValidateWithContextParams): string[] {
  const { input, uploads, preset, ctx } = params

  if (isNil(preset.edit)) {
    return [`${preset.title} cannot edit videos`]
  }

  if (!isNil(ctx.editReason)) {
    return [ctx.editReason]
  }

  if (!isNonEmptyString(input.editSource)) {
    return [EDIT_NEEDS_CLIP]
  }

  const clip = uploads[input.editSource]

  if (isNil(clip) || clip.missing === true) {
    return ['The video to edit is missing. Relink or remove it.']
  }

  if (clip.kind !== 'video') {
    return ['Only a video can be edited here']
  }

  return [...lengthErrors(clip, preset.edit), ...sizeErrors(clip, preset.edit)]
}

interface ImageErrorsParams {
  input: GenerationInput
  uploads: UploadsById
  preset: VideoPreset
}

function imageErrors(params: ImageErrorsParams): string[] {
  const { input, uploads, preset } = params
  const limit = preset.edit?.images ?? 0

  if (isEmpty(input.references)) {
    return []
  }

  if (limit === 0) {
    return [`${preset.title} takes no reference images in Edit`]
  }

  const errors: string[] = []

  const isImagesOnly = input.references.every((id) => {
    return uploads[id]?.kind === 'image'
  })

  if (!isImagesOnly) {
    errors.push('Edit takes only images as references')
  }

  if (input.references.length > limit) {
    errors.push(`${preset.title} takes up to ${limit} reference images in Edit`)
  }

  return errors
}

/**
 * Without cloud storage the clip has to fit inside the request, which few models allow.
 */
function remoteErrors(params: ValidateWithContextParams): string[] {
  const { input, uploads, preset, ctx } = params

  // Unknown while loading, so no error until the status resolves.
  if (ctx.remoteConfigured !== false || isNil(preset.edit)) {
    return []
  }

  if (editClipTransport(preset.edit, false) === 'url') {
    return [EDIT_NEEDS_REMOTE]
  }

  const clip = editClipOf(input, uploads)
  const limit = preset.edit.inlineMaxBytes ?? 0

  if (isNil(clip) || clip.sizeBytes <= limit) {
    return []
  }

  const mb = Math.floor(limit / BYTES_PER_MB)

  return [`Too large to send without cloud storage (max ${mb} MB)`]
}

function validateEdit(params: ValidateWithContextParams): EditValidation {
  return {
    clip: resultOf(clipErrors(params)),
    references: resultOf(imageErrors(params)),
    limits: resultOf(remoteErrors(params)),
  }
}

/**
 * Reason an edit-only model gives in Frames and References.
 */
export function editOnlyDetails(preset: VideoPreset): VideoInputDetails {
  const reason = `${preset.title} only edits videos`

  return {
    validation: { ok: false, errors: [reason], warnings: [] },
    reasons: { ...emptyReasons(), settings: reason },
  }
}

interface EditDetailsParams extends ValidateWithContextParams {
  status: RuleResult
  isSettingsOnly: boolean
}

/**
 * Edit has its own rules, because the clip sets the length and the shape.
 */
export function editInputDetails(params: EditDetailsParams): VideoInputDetails {
  const { input, uploads, preset, ctx, status, isSettingsOnly } = params
  const rules = validateEdit({ input, uploads, preset, ctx })
  const limits = validateLimits({ input, uploads, preset, ctx })
  let prompt: RuleResult | null = null

  if (!isSettingsOnly) {
    prompt = validatePrompt(input, preset)
  }

  const groups = compact([status, rules.clip, prompt, rules.references, rules.limits, limits])

  const errors = groups.flatMap((group) => {
    return group.errors
  })

  return {
    validation: {
      ok: isEmpty(errors),
      errors,
      warnings: groups.flatMap((group) => {
        return group.warnings
      }),
    },
    reasons: {
      ...emptyReasons(),
      provider: firstError(status),
      frames: firstError(rules.clip),
      prompt: firstError(prompt),
      references: firstError(rules.references),
      limit: firstError(rules.limits) ?? firstError(limits),
      clipLimit: firstError(rules.limits),
    },
  }
}
