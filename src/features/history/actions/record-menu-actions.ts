import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { canCancelInGrace, isLocalPreset } from '@/core/submit-state'
import { cancelGeneration } from '@/features/generator/generate/cancel-generation'
import { applyRecordToGenerator, captureFrameAt } from '@/features/generator/record-input'
import { cancelGenerationRequest, revealGeneration } from '@/lib/api/generations'
import { canonicalPrompt } from '@/lib/feed/record-selectors'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { copyText, toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

/** Grabs the first or last frame of a finished video and arms it as the start frame. */
export async function captureFrame(
  record: GenerationRecord,
  at: 'first' | 'last',
): Promise<boolean> {
  try {
    await captureFrameAt(record, at)
    toast.success('Start frame set')

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

/**
 * Applies a record as input for the active generator tab.
 * @public
 */
export async function applyRecordInput(record: GenerationRecord): Promise<boolean> {
  try {
    return (await applyRecordToGenerator(record)) === 'added'
  } catch (error) {
    toastError(error)

    return false
  }
}

export async function copyPrompt(record: GenerationRecord): Promise<void> {
  await copyText(canonicalPrompt(record), 'Prompt copied')
}

export async function copySeed(record: GenerationRecord): Promise<void> {
  const seed = record.seedUsed ?? record.input.seed

  if (isNil(seed)) {
    toast.error('No seed recorded')

    return
  }

  await copyText(String(seed), 'Seed copied')
}

export async function revealRecord(record: GenerationRecord): Promise<void> {
  try {
    await revealGeneration(record.id)
  } catch (error) {
    toastError(error)
  }
}

/**
 * Stops a running custom job through the endpoint cancel route.
 */
export async function stopInComfyUI(record: GenerationRecord): Promise<void> {
  const isConfirmed = await confirmAction({
    title: 'Stop this job?',
    message: 'The provider may keep running and still charge it.',
    confirmLabel: 'Stop job',
    cancelLabel: 'Keep running',
    tone: 'danger',
  })

  if (!isConfirmed) {
    return
  }

  try {
    await cancelGenerationRequest(record.id)
    toast.success('Stopped here, may still be charged')
    await refreshHistoryFeeds()
  } catch (error) {
    toastError(error)
  }
}

/** A run on this Mac ends at once and costs nothing. A ComfyUI job asks first. */
export async function stopRecord(record: GenerationRecord): Promise<void> {
  if (isLocalPreset(record.input.presetId)) {
    await cancelGeneration(record.id)

    return
  }

  await stopInComfyUI(record)
}

/** Cancels a grace-window record, true means the menu should not open the dialog. */
export function cancelInGrace(record: GenerationRecord): boolean {
  if (!canCancelInGrace(record)) {
    return false
  }

  void cancelGeneration(record.id)

  return true
}
