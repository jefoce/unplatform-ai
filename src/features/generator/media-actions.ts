import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { getPreset } from '@/core/presets'
import type { GenerationRecord, GeneratorTab } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { presetForTab } from '@/core/video-edit/edit-preset'
import {
  addBlockReason,
  REFERENCE_LIMIT_REACHED,
  referenceRoom,
} from '@/features/generator/reference-rules'
import type { PickerOutputCandidate } from '@/features/media-picker/picker/store'
import { attachedText, type ReferenceOutcome } from '@/features/shared/reference-outcome'
import { createImageOutputUpload } from '@/lib/api/images'
import { linkFolderFile, linkGenerationFile } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { attachedFolderUpload, folderTargetFromUpload, type MediaTarget } from './media-rules'
import { applyRecordToGenerator } from './record-input'
import { useGeneratorStore } from './store/store'

async function linkedUpload(upload: UploadItem): Promise<UploadItem | null> {
  const folder = folderTargetFromUpload(upload)

  if (isNil(folder)) {
    return upload
  }

  try {
    return await linkFolderFile(folder)
  } catch (error) {
    toastError(error)

    return null
  }
}

const APPLIED_TEXT = {
  frames: 'Start frame set',
  references: 'Added as reference',
  edit: 'Video ready to edit',
  unknown: 'Added as reference',
} satisfies Record<GeneratorTab, string>

async function applyRecord(
  record: GenerationRecord,
  versionId?: string,
): Promise<ReferenceOutcome> {
  const { tab } = useGeneratorStore.getState()

  try {
    const outcome = await applyRecordToGenerator(record, versionId)

    if (outcome === 'blocked') {
      toast.error(REFERENCE_LIMIT_REACHED)
    }

    if (outcome === 'added') {
      toast.success(APPLIED_TEXT[tab])
    }

    return outcome
  } catch (error) {
    toastError(error)

    return 'failed'
  }
}

function applyUploadFrame(upload: UploadItem): ReferenceOutcome {
  const store = useGeneratorStore.getState()

  if (upload.kind === 'audio' && getPreset(store.presetId).frames.audio === true) {
    store.setAudioTrack(upload)
    toast.success('Audio track set')

    return 'added'
  }

  if (upload.kind !== 'image') {
    return 'blocked'
  }

  store.setFrame('start', upload)
  toast.success('Start frame set')

  return 'added'
}

export function applyUploadClip(upload: UploadItem): ReferenceOutcome {
  useGeneratorStore.getState().setEditSource(upload)
  toast.success(APPLIED_TEXT.edit)

  return 'added'
}

interface UploadReferenceOptions {
  isQuiet?: boolean
}

/**
 * Adds one upload to the video references. A quiet call leaves every message to its caller.
 */
export function applyUploadReference(
  upload: UploadItem,
  options: UploadReferenceOptions = {},
): ReferenceOutcome {
  const { isQuiet = false } = options
  const store = useGeneratorStore.getState()
  const { references, uploadsById } = store

  if (references.includes(upload.id)) {
    store.upsertUploads([upload])

    if (!isQuiet) {
      toast.error(attachedText({ id: upload.id, references, uploadsById }))
    }

    return 'already-attached'
  }

  const preset = presetForTab(getPreset(store.presetId), store.tab)
  const room = referenceRoom({ preset, references, uploadsById })
  const reason = addBlockReason({ kind: upload.kind, room, preset })

  if (!isNil(reason)) {
    if (!isQuiet) {
      toast.error(reason)
    }

    return 'blocked'
  }

  store.addReferences([upload])

  if (!isQuiet) {
    toast.success('Added as reference')
  }

  return 'added'
}

/**
 * Applies a target to the current generator tab, linking folder files first.
 * The tab is the one the user saw at the click, also when the link takes a while.
 */
export async function applyMedia(target: MediaTarget): Promise<ReferenceOutcome> {
  if (target.kind === 'record') {
    return applyRecord(target.record, target.versionId)
  }

  const { tab } = useGeneratorStore.getState()
  const attached = attachedFolderUpload(target.upload, useGeneratorStore.getState())
  const upload = attached ?? (await linkedUpload(target.upload))

  if (isNil(upload)) {
    return 'failed'
  }

  if (tab === 'frames') {
    return applyUploadFrame(upload)
  }

  if (tab === 'edit' && upload.kind === 'video') {
    return applyUploadClip(upload)
  }

  return applyUploadReference(upload)
}

export interface ImageOutputParams {
  recordId: string
  outputId: string
  versionId?: string
}

interface ImageOutputFrameParams extends ImageOutputParams {
  slot: 'start' | 'end'
}

export async function imageOutputUpload(params: ImageOutputParams): Promise<UploadItem | null> {
  try {
    return await createImageOutputUpload(params)
  } catch (error) {
    toastError(error)

    return null
  }
}

/** Copies an image output into uploads and puts it in a frame slot. */
export async function applyImageOutputFrame(params: ImageOutputFrameParams): Promise<boolean> {
  const { slot, ...output } = params
  const upload = await imageOutputUpload(output)

  if (isNil(upload)) {
    return false
  }

  const store = useGeneratorStore.getState()

  if (store.tab !== 'frames') {
    store.setTab('frames')
  }

  store.setFrame(slot, upload)
  const message = slot === 'start' ? 'Start frame set' : 'End frame set'

  toast.success(message)

  return true
}

/** Links a picker generation tile into uploads. Null after a reported failure. */
export async function linkPickerOutput(
  candidate: PickerOutputCandidate,
): Promise<UploadItem | null> {
  const { recordId, outputId, versionId } = candidate

  if (candidate.recordKind === 'image') {
    if (isNil(outputId)) {
      return null
    }

    return imageOutputUpload({ recordId, outputId, versionId })
  }

  try {
    return await linkGenerationFile({ generationId: recordId, versionId })
  } catch (error) {
    toastError(error)

    return null
  }
}
