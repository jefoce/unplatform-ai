import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MediaKind } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { titleForMedia } from '@/features/image-generator/tool-input-picker'
import { type ToolModeInput, useToolModeStore } from '@/features/image-generator/tool-mode-store'
import { referenceSourceFor } from '@/features/shared/history-version-store'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

import { applyImageOutputReference } from './media-actions'
import { useVideoToolModeStore } from './panel/video-tool-mode-store'
import { linkRecordReference } from './record-input'
import { addBlockReason, REFERENCE_LIMIT_REACHED, referenceRoom } from './reference-rules'
import { useGeneratorStore } from './store/store'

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

async function applyRecordReference(params: ApplyRecordReferenceParams): Promise<boolean> {
  const { record, versionId, isQuiet } = params
  const reason = recordBlockReason()

  if (!isNil(reason)) {
    toast.error(reason)

    return false
  }

  try {
    const upload = await linkRecordReference(record, versionId)
    const isAdded = useGeneratorStore.getState().references.includes(upload.id)

    if (!isAdded) {
      toast.error(REFERENCE_LIMIT_REACHED)

      return false
    }

    if (!isQuiet) {
      toast.success('Added as reference')
    }

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

function activeToolMediaKind(): MediaKind | null {
  const mediaKind: MediaKind = currentWorkspaceTab() === 'video' ? 'video' : 'image'

  const toolKind =
    mediaKind === 'video'
      ? useVideoToolModeStore.getState().toolKind
      : useToolModeStore.getState().toolKind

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

  useToolModeStore.getState().setInput(input)
}

/**
 * Routes a reference into the active prompt bar: the tool input when a tool
 * is selected, otherwise the model references or the mask area flow.
 */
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
): Promise<boolean> {
  const { isQuiet = false } = options
  const mediaKind = activeToolMediaKind()

  if (!isNil(mediaKind)) {
    if (item.recordKind !== mediaKind) {
      toast.error(`This tool takes ${mediaKind}s`)

      return false
    }

    setToolInput(item, mediaKind)

    return true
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
