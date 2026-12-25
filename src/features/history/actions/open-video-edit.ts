'use client'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { focusGenerator } from '@/features/generator/focus-generator'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { linkRecordEdit } from '@/features/generator/record-input'
import { closeViewers } from '@/features/viewers/close-viewers'
import { toastError } from '@/lib/notify'

/**
 * Puts the version on show into the Edit slot and brings the panel forward.
 */
export async function openVideoEdit(record: GenerationRecord, versionId?: string): Promise<void> {
  try {
    await linkRecordEdit(record, versionId)
    useVideoToolModeStore.getState().exit()
    closeViewers()
    focusGenerator()
  } catch (error) {
    toastError(error)
  }
}
