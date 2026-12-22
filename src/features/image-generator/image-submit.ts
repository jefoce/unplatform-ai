'use client'

import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadsById } from '@/core/api/uploads'
import { CATALOG_MISSING_REASON } from '@/core/catalog'
import type { MaskAreaRect, MaskAreaShape, MaskDoc } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageDraft } from '@/core/validation/image'
import { validateMaskInput } from '@/core/validation/mask'
import { confirmMlxMemory, isMlxPreset } from '@/features/shared/confirm-mlx-memory'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { requestNotifications } from '@/features/shared/request-notifications'
import { refreshCredits } from '@/lib/api/credits'
import { freshPresetReason } from '@/lib/api/endpoints-status'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { createImage } from '@/lib/api/images'
import { saveMaskFiles } from '@/lib/api/masks'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'
import { errorTextOf, plainError } from '@/lib/submit-error'

import { imageDraftForPreset, imageOptionChangeNotes } from './image-draft'
import { imageSubmitError } from './image-submit-error'
import { imageInputFromState } from './image-submit-input'
import { createImageSubmitTracker } from './image-submit-tracker'
import { discardMaskFiles } from './mask-doc'
import { masksForSubmit } from './mask-draft'
import { watchMaskRun } from './mask-runs'
import { maskModelSwitch } from './preset'
import { useImageGeneratorStore } from './store'

/**
 * Notes for the image draft fields that a new preset changed.
 */
function draftNotes(before: ImageGenerationInput, after: ImageGenerationInput): string[] {
  const notes: string[] = []

  notes.push(...imageOptionChangeNotes(before, after))

  const removed = before.references.length - after.references.length

  if (removed > 0) {
    const suffix = removed === 1 ? '' : 's'

    notes.push(`Removed ${removed} image reference${suffix}`)
  }

  return notes
}

/**
 * Preset for the draft, after the freshness check. Null means a toast was shown.
 */
async function readyPreset(id: string): Promise<ImagePreset | null> {
  const fresh = await freshPresetReason(id)

  if (!isNil(fresh)) {
    toast.error(fresh)

    return null
  }

  const preset = findImagePreset(id)

  if (isNil(preset)) {
    toast.error(CATALOG_MISSING_REASON)
  }

  return preset ?? null
}

interface MaskSubmitState extends ImageGenerationInput {
  maskDoc?: MaskDoc | null
}

interface MaskSubmitBlockParams {
  preset: ImagePreset
  state: MaskSubmitState
}

/**
 * Why the current mask draft cannot submit on this preset.
 * A mask draft never falls back to a plain paid generation.
 */
function maskSubmitBlock(params: MaskSubmitBlockParams): string | null {
  const { preset, state } = params
  const reason = validateMaskInput({ preset, input: imageInputFromState(state) })

  if (isNil(reason)) {
    return null
  }

  return maskModelSwitch(preset)?.reason ?? reason
}

/**
 * Preset for the live store id, rechecked when a swap raced the click.
 */
async function presetForDraft(params: MaskSubmitBlockParams): Promise<ImagePreset | null> {
  const { preset, state } = params

  if (state.presetId === preset.id) {
    return preset
  }

  return readyPreset(state.presetId)
}

interface SubmitPresetResult {
  preset: ImagePreset
  block: string | null
}

/**
 * Preset for the live draft and any mask block before the paid request.
 */
async function prepareSubmitPreset(presetId: string): Promise<SubmitPresetResult | null> {
  let preset = await readyPreset(presetId)

  if (isNil(preset)) {
    return null
  }

  preset = await presetForDraft({ preset, state: useImageGeneratorStore.getState() })

  if (isNil(preset)) {
    return null
  }

  const block = maskSubmitBlock({ preset, state: useImageGeneratorStore.getState() })

  return { preset, block }
}

/**
 * Preset and mask block after the ready check.
 * A model swap can land while the ready check runs.
 */
async function recheckSubmitPreset(preset: ImagePreset): Promise<SubmitPresetResult | null> {
  const state = useImageGeneratorStore.getState()
  const next = await presetForDraft({ preset, state })

  if (isNil(next)) {
    return null
  }

  return { preset: next, block: maskSubmitBlock({ preset: next, state }) }
}

/**
 * Toasts the fields a preset changed, if any.
 */
function notifyDraftNotes(notes: string[]): void {
  if (isEmpty(notes)) {
    return
  }

  toast(notes.join(' \u00b7 '))
}

/**
 * First validation problem of the submit body, null when it can run.
 */
interface SubmitInputProblemParams {
  preset: ImagePreset
  input: ImageGenerationInput
  uploads: UploadsById
}

function submitInputProblem(params: SubmitInputProblemParams): string | null {
  const { preset, input, uploads } = params
  const problems = validateImageDraft({ preset, input, uploads })

  if (isEmpty(problems)) {
    return null
  }

  const [message = 'Invalid input'] = problems.map(issueText)

  return message
}

function blockedSubmit(message: string): FriendlyError {
  toast.error(message)

  return plainError(message)
}

/**
 * Toast for the run the user just started.
 */
function imageRunMessage(count: number): string {
  if (count > 1) {
    return `Generating ${count} images`
  }

  return 'Generating image'
}

/**
 * Validates the current image draft, then submits it through the image API.
 */
export async function submitImageDraft(): Promise<FriendlyError | null> {
  const state = useImageGeneratorStore.getState()
  const tracker = createImageSubmitTracker(state.presetId)

  try {
    await masksForSubmit()

    const prepared = await prepareSubmitPreset(state.presetId)

    if (isNil(prepared)) {
      return null
    }

    if (!isNil(prepared.block)) {
      return blockedSubmit(prepared.block)
    }

    const rechecked = await recheckSubmitPreset(prepared.preset)

    if (isNil(rechecked)) {
      return null
    }

    if (!isNil(rechecked.block)) {
      return blockedSubmit(rechecked.block)
    }

    const preset = rechecked.preset
    const current = useImageGeneratorStore.getState()
    const before = imageInputFromState(current)
    const input = imageDraftForPreset({ ...before, maskDoc: current.maskDoc }, preset)
    const notes = draftNotes(before, input)

    notifyDraftNotes(notes)

    useImageGeneratorStore.setState({
      ...input,
      maskPrimaryImageId: input.maskPrimaryImageId,
      maskDoc: input.maskDoc,
      masks: [...(input.masks ?? [])],
    })

    // The submit body carries the stored area doc so Reuse can restore it.
    const submitState = useImageGeneratorStore.getState()
    const submit = imageInputFromState(submitState)

    const problem = submitInputProblem({
      preset,
      input: submit,
      uploads: submitState.uploadsById,
    })

    if (!isNil(problem)) {
      return blockedSubmit(problem)
    }

    if (isMlxPreset(submit.presetId) && !(await confirmMlxMemory(submit))) {
      return null
    }

    requestNotifications()

    tracker.begin()
    const created = await createImage(submit, newIdempotencyKey())

    tracker.accepted()
    watchMaskRun(created)
    toast.success(imageRunMessage(input.count))
    await Promise.all([refreshImages(), refreshCredits(true)])

    return null
  } catch (error) {
    const entry = imageSubmitError(error)

    tracker.recordFailure(entry)
    toast.error(errorTextOf(entry))

    return entry
  }
}

interface PersistMaskSetParams {
  masks: string[]
  rects: readonly (MaskAreaRect | null)[]
  shapes: readonly MaskAreaShape[]
  prompts: readonly (string | undefined)[]
  regions: readonly MaskRegion[]
  refs: readonly MaskEditorRef[]
}

async function persistMaskSet(params: PersistMaskSetParams): Promise<void> {
  const { masks, rects, shapes, prompts, regions, refs } = params
  const before = useImageGeneratorStore.getState()
  const beforeRegions = useMaskRegionsStore.getState().regions

  // Commit the draft before the file round trip, so the mask card shows the
  // applied areas and refs at once. Placeholder ids are replaced below.
  useImageGeneratorStore.getState().setMasks({
    masks: [...masks],
    files: regions.map((region) => {
      return region.maskId
    }),
    rects,
    shapes,
    prompts,
    regions,
    refs,
  })

  let files: string[]

  try {
    files = await saveMaskFiles(masks)
  } catch (error) {
    useImageGeneratorStore.setState({
      maskDoc: before.maskDoc,
      masks: before.masks,
      uploadsById: before.uploadsById,
      prompt: before.prompt,
    })

    useMaskRegionsStore.setState({ regions: beforeRegions })

    throw error
  }

  const afterSave = useImageGeneratorStore.getState()

  const keptPrompts = prompts.map((prompt, index) => {
    return prompt ?? afterSave.maskDoc?.areas[index]?.prompt
  })

  afterSave.setMasks({
    masks: [...masks],
    files,
    rects,
    shapes,
    prompts: keptPrompts,
    regions,
    refs,
  })

  discardMaskFiles(before.maskDoc)
}

/**
 * Stores the applied editor masks as the prompt box MASK ref.
 * The prompt box Generate button is the only run path.
 */
export async function storeMaskGeneration(params: PersistMaskSetParams): Promise<void> {
  try {
    await persistMaskSet(params)
  } catch (error) {
    toastError(error)
  }
}
