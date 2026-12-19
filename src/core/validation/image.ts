import { isNil, upperFirst } from 'lodash-es'

import type { UploadsById } from '../api/uploads'
import { IMAGE_REFERENCE_MAX } from '../constants'
import { isNonEmptyString } from '../guards'
import type { MediaKindCounts } from '../media/media-types'
import { imageCountMax } from '../presets/image/limits'
import type {
  ImageAspectChoice,
  ImageComplexity,
  ImageOption,
  ImagePreset,
} from '../presets/image/types'
import { missingSlots } from '../prompt-tokens'
import type { ImageGenerationInput } from '../schemas/image-record'
import { type ImageDraftDetails, issueText, type ValidationIssue } from './common'
import { missingReferenceText } from './references'

interface ControlCheckParams<T extends string> {
  label: string
  options: readonly ImageOption<T>[] | null
  value: T | null
}

const issue = (text: string): ValidationIssue[] => {
  return [{ type: 'text', text }]
}

const checkControl = <T extends string>(params: ControlCheckParams<T>): ValidationIssue[] => {
  const { label, options, value } = params

  if (isNil(options)) {
    if (isNil(value)) {
      return []
    }

    return issue(`This model does not take a ${label}`)
  }

  if (isNil(value)) {
    return issue(`Choose a ${label}`)
  }

  const isSupported = options.some((option) => {
    return option.value === value
  })

  if (!isSupported) {
    return issue(`${upperFirst(label)} is not supported by this model`)
  }

  return []
}

interface PromptProblems {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

const promptProblems = (preset: ImagePreset, prompt: string): PromptProblems => {
  if (!isNonEmptyString(prompt.trim())) {
    if (preset.promptOptional === true) {
      return { errors: [], warnings: [] }
    }

    return { errors: issue('Prompt is required'), warnings: [] }
  }

  if (preset.promptMaxChars > 0 && prompt.length > preset.promptMaxChars) {
    return { errors: [], warnings: issue('Prompt is too long') }
  }

  return { errors: [], warnings: [] }
}

const countProblems = (preset: ImagePreset, count: number): ValidationIssue[] => {
  if (Number.isInteger(count) && count >= 1 && count <= imageCountMax(preset)) {
    return []
  }

  return issue('Invalid image count')
}

const aspectProblems = (preset: ImagePreset, aspectRatio: ImageAspectChoice): ValidationIssue[] => {
  if (preset.aspectRatios.includes(aspectRatio)) {
    return []
  }

  return issue('Aspect ratio is not supported by this model')
}

const referenceCapProblems = (preset: ImagePreset, count: number): ValidationIssue[] => {
  if (count <= Math.min(preset.referenceMax, IMAGE_REFERENCE_MAX)) {
    return []
  }

  return issue('Too many references')
}

/**
 * Image references in the draft, with the mask primary in the first slot.
 */
function imageReferenceCount(input: ImageGenerationInput): number {
  if (isNil(input.maskPrimaryImageId)) {
    return input.references.length
  }

  return input.references.length + 1
}

const missingReferenceProblems = (
  input: ImageGenerationInput,
  uploads: UploadsById,
): ValidationIssue[] => {
  return input.references.flatMap((id, index) => {
    const upload = uploads[id]

    if (isNil(upload) || upload.missing === true) {
      return issue(missingReferenceText(index))
    }

    return []
  })
}

const referenceProblems = (preset: ImagePreset, count: number): ValidationIssue[] => {
  const required = preset.referencesRequired?.image ?? 0

  if (count < required) {
    const suffix = required === 1 ? '' : 's'

    return issue(`This model needs ${required} image reference${suffix}`)
  }

  return referenceCapProblems(preset, count)
}

const complexityProblems = (
  preset: ImagePreset,
  value: ImageComplexity | null,
): ValidationIssue[] => {
  if (isNil(value)) {
    return []
  }

  const options = preset.complexities ?? null

  if (isNil(options)) {
    return issue('This model does not take a complexity')
  }

  const isSupported = options.some((option) => {
    return option.value === value
  })

  if (!isSupported) {
    return issue('Complexity is not supported by this model')
  }

  return []
}

const seedProblems = (preset: ImagePreset, seed: number | null): ValidationIssue[] => {
  if (isNil(seed)) {
    return []
  }

  if (!preset.seed) {
    return issue('This model does not take a seed')
  }

  if (!Number.isInteger(seed) || seed < 0) {
    return issue('Invalid seed')
  }

  return []
}

/** Image references are the only kind, so every slot is numbered by draft order. */
const mentionProblems = (input: ImageGenerationInput): ValidationIssue[] => {
  const counts: MediaKindCounts = { image: imageReferenceCount(input), video: 0, audio: 0 }

  return missingSlots(input.prompt, counts).map((slot) => {
    const attached = slot.kind === 'unknown' ? 0 : counts[slot.kind]

    return { type: 'missing-slot', slot, attached }
  })
}

interface ImageValidationParams {
  preset: ImagePreset
  input: ImageGenerationInput
  uploads?: UploadsById
}

function controlProblemsOf(preset: ImagePreset, input: ImageGenerationInput): ValidationIssue[] {
  return [
    ...countProblems(preset, input.count),
    ...aspectProblems(preset, input.aspectRatio),
    ...checkControl({
      label: 'resolution',
      options: preset.resolutions,
      value: input.resolution,
    }),
    ...checkControl({ label: 'quality', options: preset.qualities, value: input.quality }),
    ...checkControl({
      label: 'background',
      options: preset.backgrounds,
      value: input.background,
    }),
    ...complexityProblems(preset, input.complexity ?? null),
  ]
}

function settingsIssuesOf(params: ImageValidationParams): ValidationIssue[] {
  const { preset, input, uploads } = params
  let missing: ValidationIssue[] = []

  if (!isNil(uploads)) {
    missing = missingReferenceProblems(input, uploads)
  }

  return [
    ...missing,
    ...controlProblemsOf(preset, input),
    ...referenceProblems(preset, imageReferenceCount(input)),
    ...seedProblems(preset, input.seed),
  ]
}

/**
 * Everything except the prompt. The estimate runs while these pass.
 */
export function validateImageSettings(
  preset: ImagePreset,
  input: ImageGenerationInput,
): ValidationIssue[] {
  return settingsIssuesOf({ preset, input })
}

/**
 * Image settings plus missing reference checks against the loaded uploads.
 */
export function validateImageDraftSettings(params: ImageValidationParams): ValidationIssue[] {
  return settingsIssuesOf(params)
}

/** Prompt-only issues, so an empty prompt does not block the estimate. */
export function validateImagePrompt(preset: ImagePreset, prompt: string): ValidationIssue[] {
  const problems = promptProblems(preset, prompt)

  return [...problems.errors, ...problems.warnings]
}

/** Non-blocking notices, shown under the prompt instead of a toast. */
export function imageWarnings(preset: ImagePreset, input: ImageGenerationInput): ValidationIssue[] {
  const problems = promptProblems(preset, input.prompt)
  const tooMany = referenceCapProblems(preset, input.references.length)

  return [...problems.warnings, ...tooMany, ...mentionProblems(input)]
}

function inputIssuesOf(params: ImageValidationParams): ValidationIssue[] {
  return [
    ...settingsIssuesOf(params),
    ...validateImagePrompt(params.preset, params.input.prompt),
    ...mentionProblems(params.input),
  ]
}

/**
 * Returns validation issues, empty when the input is valid for the preset.
 */
export function validateImageInput(
  preset: ImagePreset,
  input: ImageGenerationInput,
): ValidationIssue[] {
  return inputIssuesOf({ preset, input })
}

function reasonText(issue: ValidationIssue | undefined): string | null {
  if (isNil(issue)) {
    return null
  }

  return issueText(issue)
}

/**
 * Draft issues, warnings and the first reason of each blocking kind.
 */
export function validateImageDraftDetails(params: ImageValidationParams): ImageDraftDetails {
  const { preset, input, uploads } = params
  let missing: ValidationIssue[] = []

  if (!isNil(uploads)) {
    missing = missingReferenceProblems(input, uploads)
  }

  const controls = controlProblemsOf(preset, input)
  const referenceIssues = referenceProblems(preset, imageReferenceCount(input))
  const seeds = seedProblems(preset, input.seed)
  const settingsIssues = [...missing, ...controls, ...referenceIssues, ...seeds]
  const prompt = promptProblems(preset, input.prompt)
  const promptIssues = [...prompt.errors, ...prompt.warnings]
  const mentions = mentionProblems(input)

  return {
    settingsIssues,
    issues: [...settingsIssues, ...promptIssues],
    warnings: [
      ...prompt.warnings,
      ...referenceCapProblems(preset, input.references.length),
      ...mentions,
    ],
    reasons: {
      reference: reasonText(missing[0]),
      settings: reasonText(controls[0] ?? seeds[0]),
      prompt: reasonText(promptIssues[0]),
      references: reasonText(referenceIssues[0]),
      mentions: reasonText(mentions[0]),
    },
  }
}

/**
 * Full image validation against the uploads already loaded for the draft.
 */
export function validateImageDraft(params: ImageValidationParams): ValidationIssue[] {
  return inputIssuesOf(params)
}
