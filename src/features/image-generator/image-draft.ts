import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { isRecord } from '@/core/guards'
import { type MaskDoc, migrateMaskDraft } from '@/core/mask/areas'
import { MASK_BLENDING_DEFAULT } from '@/core/mask/blending'
import { canTakeMask } from '@/core/mask/images'
import { localRunFor } from '@/core/presets/common/local-options'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import { imageCountMax } from '@/core/presets/image/limits'
import type {
  ImageBackground,
  ImageComplexity,
  ImageOption,
  ImagePreset,
  ImageQuality,
} from '@/core/presets/image/types'
import { resolveImageReuse } from '@/core/presets/reuse-input'
import type { ImageMaskMode, StoredImageMaskMode } from '@/core/schemas/image-record'

import type { ImageDefaults, ImageDraftValues } from './image-draft-types'
import { hasMaskDraft, maskModeFromDoc } from './mask-doc'
import { currentImagePreset, imageReferenceMax } from './preset'

interface KeepOptionParams<T extends string> {
  options: readonly ImageOption<T>[] | null
  value: T | null
  fallback: T | null
}

/**
 * Keeps a listed value, resets the rest, and hides the control when absent.
 */
function keepOption<T extends string>(params: KeepOptionParams<T>): T | null {
  const { options, value, fallback } = params

  if (isNil(options)) {
    return null
  }

  const isListed = options.some((option) => {
    return option.value === value
  })

  if (!isListed) {
    return fallback
  }

  return value
}

/**
 * Control defaults from the preset, with count independent of the native n.
 */
export function imageDefaults(preset: ImagePreset): ImageDefaults {
  return {
    count: 1,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: preset.defaultQuality,
    background: preset.defaultBackground,
    complexity: null,
    seed: null,
  }
}

/**
 * Keeps the draft values the next preset supports and keeps references in its cap.
 */
function maskModeOf(
  isCapable: boolean,
  maskMode: StoredImageMaskMode | undefined,
): ImageMaskMode | undefined {
  if (!isCapable || isNil(maskMode) || maskMode.transport === 'unknown') {
    return undefined
  }

  const { blending, ...rest } = maskMode

  if (isNil(blending) || blending === 'unknown') {
    return { ...rest, transport: maskMode.transport, blending: MASK_BLENDING_DEFAULT }
  }

  return { ...rest, transport: maskMode.transport, blending }
}

interface ImageOptionFields {
  aspectRatio: string
  resolution: string | null
  seed: number | null
  complexity?: ImageComplexity | null
  quality: ImageQuality | null
  background: ImageBackground | null
}

interface ValueNoteParams {
  label: string
  before: string | number | null | undefined
  after: string | number | null | undefined
}

function valueNote(params: ValueNoteParams): string | null {
  const { label, before, after } = params

  if (isNil(before) || before === after) {
    return null
  }

  if (isNil(after)) {
    return `${label} removed`
  }

  return `${label} set to ${after}`
}

/**
 * Notes for option values that a preset changed or removed.
 */
export function imageOptionChangeNotes(
  before: ImageOptionFields,
  after: ImageOptionFields,
): string[] {
  const notes: string[] = []

  if (!isNil(before.resolution) && before.resolution !== after.resolution) {
    notes.push(`Resolution set to ${after.resolution ?? 'none'}`)
  }

  if (before.aspectRatio !== after.aspectRatio) {
    notes.push(`Aspect set to ${after.aspectRatio}`)
  }

  const candidates = [
    valueNote({ label: 'Seed', before: before.seed, after: after.seed }),
    valueNote({ label: 'Complexity', before: before.complexity, after: after.complexity }),
    valueNote({ label: 'Quality', before: before.quality, after: after.quality }),
    valueNote({ label: 'Background', before: before.background, after: after.background }),
  ]

  for (const note of candidates) {
    if (!isNil(note)) {
      notes.push(note)
    }
  }

  return notes
}

/**
 * Reapplies the preset rules to a restored draft and follows a deprecated id.
 */
export function normalizedImageDraft(state: ImageDraftValues): Partial<ImageDraftValues> {
  const found = findImagePreset(state.presetId)

  if (isNil(found) && isCustomPresetId(state.presetId)) {
    return {}
  }

  const resolved = resolveImageReuse({
    modelId: state.presetId,
    options: {
      aspectRatio: state.aspectRatio,
      resolution: state.resolution,
      quality: state.quality,
      background: state.background,
      complexity: state.complexity ?? null,
    },
  })

  const next = imageDraftForPreset(state, currentImagePreset(resolved.presetId))
  const notes = imageOptionChangeNotes(state, next)

  if (!isNil(next.maskPrimaryImageId) && !isEmpty(state.references)) {
    notes.push('References were removed from the mask draft.')
  }

  if (isNil(next.maskPrimaryImageId) && next.references.length < state.references.length) {
    const removed = state.references.length - next.references.length
    const suffix = removed === 1 ? '' : 's'

    notes.push(`Removed ${removed} image reference${suffix}`)
  }

  if (!isEmpty(notes)) {
    toast(notes.join(' · '))
  }

  return next
}

interface MaskFields {
  maskPrimaryImageId: string | null
  maskDoc: MaskDoc | null
  maskMode: ImageMaskMode | undefined
  maskSourceRecordId: string | undefined
}

interface MaskFieldsParams {
  draft: ImageDraftValues
  preset: ImagePreset
}

/**
 * Keeps an active mask on every model, so a switch never drops the doc.
 */
function maskFieldsOf(params: MaskFieldsParams): MaskFields {
  const { draft, preset } = params
  const isCapable = canTakeMask(preset)

  const fields: MaskFields = {
    maskPrimaryImageId: null,
    maskDoc: null,
    maskMode: maskModeOf(isCapable, draft.maskMode),
    maskSourceRecordId: undefined,
  }

  if (!isCapable && !hasMaskDraft(draft)) {
    return fields
  }

  fields.maskPrimaryImageId = draft.maskPrimaryImageId ?? null
  fields.maskDoc = draft.maskDoc ?? null
  fields.maskSourceRecordId = draft.maskSourceRecordId ?? undefined

  if (isCapable && !isNil(fields.maskDoc)) {
    fields.maskMode = maskModeFromDoc({
      preset,
      doc: fields.maskDoc,
      feather: draft.maskMode?.feather,
    })
  }

  return fields
}

export function imageDraftForPreset(
  draft: ImageDraftValues,
  preset: ImagePreset,
): ImageDraftValues {
  const hasAspectRatio = preset.aspectRatios.includes(draft.aspectRatio)
  const aspectRatio = hasAspectRatio ? draft.aspectRatio : preset.defaultAspectRatio
  const seed = preset.seed ? draft.seed : null
  const maskFields = maskFieldsOf({ draft, preset })

  let references: string[] = []

  if (isNil(maskFields.maskPrimaryImageId)) {
    references = draft.references.slice(0, imageReferenceMax(preset))
  }

  return {
    presetId: preset.id,
    prompt: draft.prompt,
    count: clampImageCount(draft.count, preset),
    aspectRatio,
    resolution: keepOption({
      options: preset.resolutions,
      value: draft.resolution,
      fallback: preset.defaultResolution,
    }),
    quality: keepOption({
      options: preset.qualities,
      value: draft.quality,
      fallback: preset.defaultQuality,
    }),
    background: keepOption({
      options: preset.backgrounds,
      value: draft.background,
      fallback: preset.defaultBackground,
    }),
    complexity: keepOption({
      options: preset.complexities ?? null,
      value: draft.complexity ?? null,
      fallback: null,
    }),
    references,
    maskPrimaryImageId: maskFields.maskPrimaryImageId,
    maskRefIds: draft.maskRefIds,
    maskDoc: maskFields.maskDoc,
    masks: [...(draft.masks ?? [])],
    maskMode: maskFields.maskMode,
    maskSourceRecordId: maskFields.maskSourceRecordId,
    seed,
    local: localRunFor(draft.local, preset.local),
  }
}

/**
 * Moves a version 1 draft to an area document.
 * The stored files become one brush area each, in order, with no refs.
 */
export function migrateImageDraft(value: unknown): unknown {
  if (!isRecord(value) || 'maskDoc' in value) {
    return value
  }

  const { maskFiles, ...rest } = value

  let maskDoc: MaskDoc | null = null

  if (!isEmpty(maskFiles)) {
    maskDoc = migrateMaskDraft(value)
  }

  return { ...rest, maskDoc }
}

/**
 * Keeps the stepper inside the preset maximum and the global ceiling.
 */
export function clampImageCount(count: number, preset: ImagePreset): number {
  if (!Number.isFinite(count)) {
    return 1
  }

  return Math.min(Math.max(Math.round(count), 1), imageCountMax(preset))
}
