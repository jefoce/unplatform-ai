import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MediaKind } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { applyMedia } from '@/features/generator/media-actions'
import { attachedRecordId } from '@/features/generator/media-rules'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { linkRecordReference } from '@/features/generator/record-input'
import {
  addBlockReason,
  REFERENCE_LIMIT_REACHED,
  referenceRoom,
} from '@/features/generator/reference-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { titleForMedia } from '@/features/media-picker/tool-input/tool-input-picker'
import { referenceSourceFor } from '@/features/shared/history-version-store'
import { attachedText, type ReferenceOutcome } from '@/features/shared/reference-outcome'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/history-item'
import { toastError } from '@/lib/notify'

import { useImageToolModeStore } from './image-tool-mode-store'
import { applyImageOutputReference } from './media-actions'

function recordBlockReason(): string | null {
  const store = useGeneratorStore.getState()
  const preset = getPreset(store.presetId)

  const room = referenceRoom({
    preset,
    references: store.references,
    uploadsById: store.uploadsById,
  })

  return addBlockReason({ kind: 'video', room, preset })
}

interface ApplyRecordReferenceParams {
  record: GenerationRecord
  versionId: string | undefined
  isQuiet: boolean
}

async function applyRecordReference(params: ApplyRecordReferenceParams): Promise<ReferenceOutcome> {
  const { record, versionId, isQuiet } = params

  if (useGeneratorStore.getState().tab === 'edit') {
    return applyMedia({ kind: 'record', record, versionId })
  }

  const report = (message: string): void => {
    if (!isQuiet) {
      toast.error(message)
    }
  }

  const reportAttached = (id: string): ReferenceOutcome => {
    report(attachedText({ id, ...useGeneratorStore.getState() }))

    return 'already-attached'
  }

  // An attached video needs no free slot, so this comes before the limit.
  const attachedId = attachedRecordId({ record, versionId, state: useGeneratorStore.getState() })

  if (!isNil(attachedId)) {
    return reportAttached(attachedId)
  }

  const reason = recordBlockReason()

  if (!isNil(reason)) {
    report(reason)

    return 'blocked'
  }

  try {
    const { upload, outcome } = await linkRecordReference(record, versionId)

    if (outcome === 'already-attached') {
      return reportAttached(upload.id)
    }

    if (outcome === 'blocked') {
      report(REFERENCE_LIMIT_REACHED)
    }

    if (outcome === 'added' && !isQuiet) {
      toast.success('Added as reference')
    }

    return outcome
  } catch (error) {
    toastError(error)

    return 'failed'
  }
}

function activeToolMediaKind(): MediaKind | null {
  const mediaKind: MediaKind = currentWorkspaceTab() === 'video' ? 'video' : 'image'

  const toolKind =
    mediaKind === 'video'
      ? useVideoToolModeStore.getState().toolKind
      : useImageToolModeStore.getState().toolKind

  if (isNil(toolKind)) {
    return null
  }

  return mediaKind
}

function setToolInput(item: HistoryItem, mediaKind: MediaKind): void {
  const source = referenceSourceFor(item)

  const input: ToolModeInput = {
    source: recordSource(item),
    title: titleForMedia(mediaKind),
    mediaKind,
    recordId: source.recordId,
    versionId: source.versionId ?? null,
  }

  if (mediaKind === 'video') {
    useVideoToolModeStore.getState().setInput(input)

    return
  }

  useImageToolModeStore.getState().setInput(input)
}

interface AddReferenceOptions {
  isQuiet?: boolean
}

/**
 * Routes a reference into the active prompt bar: the tool input when a tool
 * is selected, otherwise the model references or the mask area flow.
 */
export async function addReferenceToActiveBar(
  item: HistoryItem,
  options: AddReferenceOptions = {},
): Promise<ReferenceOutcome> {
  const { isQuiet = false } = options
  const mediaKind = activeToolMediaKind()

  if (!isNil(mediaKind)) {
    if (item.recordKind !== mediaKind) {
      toast.error(`This tool takes ${mediaKind}s`)

      return 'blocked'
    }

    setToolInput(item, mediaKind)

    return 'added'
  }

  if (isVideoItem(item)) {
    return applyRecordReference({
      record: item.source,
      versionId: referenceSourceFor(item).versionId,
      isQuiet,
    })
  }

  const source = referenceSourceFor(item)

  return applyImageOutputReference(
    {
      recordId: source.recordId,
      outputId: item.id,
      versionId: source.versionId,
    },
    isQuiet,
  )
}
