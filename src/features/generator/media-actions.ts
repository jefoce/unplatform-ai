import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MaskDoc } from '@/core/mask/areas'
import { getPreset } from '@/core/presets'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { Dict } from '@/core/utility-types'
import {
  REFERENCE_LIMIT_REACHED,
  referenceBlockReason,
  referenceRoom,
} from '@/features/generator/reference-rules'
import { imageCanAdd } from '@/features/image-generator/image-picker'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import type { PickerOutputCandidate } from '@/features/media-picker/picker/store'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { fetchGenerationsByIds } from '@/lib/api/generations'
import { createImageOutputUpload } from '@/lib/api/images'
import { linkFolderFile } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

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

async function applyRecord(record: GenerationRecord, versionId?: string): Promise<boolean> {
  const isFrames = useGeneratorStore.getState().tab === 'frames'

  try {
    const isApplied = await applyRecordToGenerator(record, versionId)

    if (!isApplied) {
      toast.error(REFERENCE_LIMIT_REACHED)

      return false
    }

    const message = isFrames ? 'Start frame set' : 'Added as reference'

    toast.success(message)

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

function applyUploadFrame(upload: UploadItem): boolean {
  if (upload.kind !== 'image') {
    return false
  }

  useGeneratorStore.getState().setFrame('start', upload)
  toast.success('Start frame set')

  return true
}

function applyUploadReference(upload: UploadItem): boolean {
  const store = useGeneratorStore.getState()
  const preset = getPreset(store.presetId)

  const room = referenceRoom({
    preset,
    references: store.references,
    uploadsById: store.uploadsById,
  })

  const reason = referenceBlockReason({
    kind: upload.kind,
    max: preset.references[upload.kind],
    room: room[upload.kind],
    isAttached: store.references.includes(upload.id),
  })

  if (!isNil(reason)) {
    toast.error(reason)

    return false
  }

  store.addReferences([upload])
  toast.success('Added as reference')

  return true
}

/**
 * Applies a target to the current generator tab, linking folder files first.
 * Reads the live store, so callers never pass stale draft state.
 */
export async function applyMedia(target: MediaTarget): Promise<boolean> {
  if (target.kind === 'record') {
    return applyRecord(target.record, target.versionId)
  }

  const attached = attachedFolderUpload(target.upload, useGeneratorStore.getState())
  const upload = attached ?? (await linkedUpload(target.upload))

  if (isNil(upload)) {
    return false
  }

  if (useGeneratorStore.getState().tab === 'frames') {
    return applyUploadFrame(upload)
  }

  return applyUploadReference(upload)
}

interface ImageOutputParams {
  recordId: string
  outputId: string
  versionId?: string
}

interface ImageOutputFrameParams extends ImageOutputParams {
  slot: 'start' | 'end'
}

async function imageOutputUpload(params: ImageOutputParams): Promise<UploadItem | null> {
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

interface MaskSnapshot {
  doc: MaskDoc
  primaryImageId: string
  sourceRecordId: string | null
  prompt: string
  uploads: UploadItem[]
  referenceUploads: UploadItem[]
}

function referenceUploadsOf(references: string[], uploadsById: Dict<UploadItem>): UploadItem[] {
  return references.flatMap((id) => {
    const upload = uploadsById[id]

    if (isNil(upload)) {
      return []
    }

    return [upload]
  })
}

function maskSnapshotOf(): MaskSnapshot | null {
  const store = useImageGeneratorStore.getState()
  const { maskDoc, maskPrimaryImageId } = store

  if (isNil(maskDoc) || isNil(maskPrimaryImageId)) {
    return null
  }

  return {
    doc: maskDoc,
    primaryImageId: maskPrimaryImageId,
    sourceRecordId: store.maskSourceRecordId ?? null,
    prompt: store.prompt,
    uploads: Object.values(store.uploadsById),
    referenceUploads: referenceUploadsOf(store.references, store.uploadsById),
  }
}

function restoreMaskSnapshot(snapshot: MaskSnapshot): void {
  const store = useImageGeneratorStore.getState()

  store.restoreMask({
    doc: snapshot.doc,
    primaryImageId: snapshot.primaryImageId,
    sourceRecordId: snapshot.sourceRecordId,
    prompt: snapshot.prompt,
    uploads: snapshot.uploads,
  })

  store.replaceReferences(snapshot.referenceUploads)
}

function replaceMaskWithReference(upload: UploadItem): boolean {
  const snapshot = maskSnapshotOf()

  if (isNil(snapshot)) {
    return false
  }

  const store = useImageGeneratorStore.getState()

  store.detachMask()
  store.addReferences([upload])

  toast.success('Added as reference', {
    action: {
      label: 'Undo',
      onClick: () => {
        restoreMaskSnapshot(snapshot)
      },
    },
  })

  return true
}

/**
 * Adds a copied output to the image draft, reporting the rule that blocked it.
 */
async function applyImageDraftReference(upload: UploadItem): Promise<boolean> {
  const store = useImageGeneratorStore.getState()

  if (!isNil(store.maskPrimaryImageId)) {
    const isReplaced = await confirmAction({
      title: 'Replace the mask with a reference?',
      message: 'The mask and its areas will be removed.',
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })

    if (!isReplaced) {
      return false
    }

    return replaceMaskWithReference(upload)
  }

  const blocked = imageCanAdd(upload)

  if (!isNil(blocked)) {
    toast.error(blocked)

    return false
  }

  store.addReferences([upload])
  toast.success('Added as reference')

  return true
}

/** Copies an image output into uploads and adds it to the active workspace draft. */
export async function applyImageOutputReference(params: ImageOutputParams): Promise<boolean> {
  const upload = await imageOutputUpload(params)

  if (isNil(upload)) {
    return false
  }

  if (currentWorkspaceTab() === 'image') {
    return applyImageDraftReference(upload)
  }

  return applyUploadReference(upload)
}

type PickerOutputTarget = 'reference' | 'start' | 'end'

interface ApplyPickerOutputParams {
  candidate: PickerOutputCandidate
  target: PickerOutputTarget
}

/** Applies a picker generation tile to a reference or frame slot. */
export async function applyPickerOutput(params: ApplyPickerOutputParams): Promise<boolean> {
  const { candidate, target } = params

  if (candidate.recordKind === 'image') {
    if (isNil(candidate.outputId)) {
      return false
    }

    const output = {
      recordId: candidate.recordId,
      outputId: candidate.outputId,
      versionId: candidate.versionId,
    }

    if (target === 'reference') {
      return applyImageOutputReference(output)
    }

    return applyImageOutputFrame({ ...output, slot: target })
  }

  const result = await fetchGenerationsByIds([candidate.recordId])
  const record = result.items.at(0)

  if (isNil(record)) {
    return false
  }

  return applyMedia({ kind: 'record', record, versionId: candidate.versionId })
}
