import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MaskDoc } from '@/core/mask/areas'
import { type ImageMaskMode, knownImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { Dict } from '@/core/utility-types'
import {
  applyUploadReference,
  type ImageOutputParams,
  imageOutputUpload,
} from '@/features/generator/media-actions'
import { attachedText, type ReferenceOutcome } from '@/features/shared/reference-outcome'
import { currentWorkspaceTab } from '@/features/shared/use-workspace-tab'

import { imageCanAdd } from './image-picker'
import { confirmMaskReplacedByReference } from './mask-replace'
import { useImageGeneratorStore } from './store'

interface MaskSnapshot {
  doc: MaskDoc
  primaryImageId: string
  sourceRecordId: string | null
  prompt: string
  maskMode?: ImageMaskMode
  masks: string[]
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
    maskMode: knownImageMaskMode(store.maskMode),
    masks: store.masks,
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
    masks: snapshot.masks,
    uploads: snapshot.uploads,
    maskMode: snapshot.maskMode,
  })

  store.replaceReferences(snapshot.referenceUploads)
}

/**
 * Adds a copied output to the image draft, reporting the rule that blocked it.
 */
export async function applyImageDraftReference(
  upload: UploadItem,
  isQuiet = false,
): Promise<ReferenceOutcome> {
  const store = useImageGeneratorStore.getState()
  const { references, uploadsById } = store

  if (references.includes(upload.id)) {
    store.upsertUploads([upload])

    if (!isQuiet) {
      toast.error(attachedText({ id: upload.id, references, uploadsById }))
    }

    return 'already-attached'
  }

  const blocked = imageCanAdd(upload)

  if (!isNil(blocked)) {
    if (!isQuiet) {
      toast.error(blocked)
    }

    return 'blocked'
  }

  const snapshot = maskSnapshotOf()

  if (!(await confirmMaskReplacedByReference())) {
    return 'cancelled'
  }

  store.addReferences([upload])

  if (isNil(snapshot)) {
    if (!isQuiet) {
      toast.success('Added as reference')
    }

    return 'added'
  }

  // A replaced mask keeps its undo toast even in a quiet batch.
  toast.success('Added as reference', {
    action: {
      label: 'Undo',
      onClick: () => {
        restoreMaskSnapshot(snapshot)
      },
    },
  })

  return 'added'
}

/**
 * Copies an image output into uploads and adds it to the draft of the workspace
 * that was open at the call, also when the user moved on meanwhile.
 */
export async function applyImageOutputReference(
  params: ImageOutputParams,
  isQuiet = false,
): Promise<ReferenceOutcome> {
  const tab = currentWorkspaceTab()
  const upload = await imageOutputUpload(params)

  if (isNil(upload)) {
    return 'failed'
  }

  if (tab === 'image') {
    return applyImageDraftReference(upload, isQuiet)
  }

  return applyUploadReference(upload, { isQuiet })
}
