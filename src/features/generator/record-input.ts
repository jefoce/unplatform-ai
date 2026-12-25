import { isNil, pick } from 'lodash-es'

import { getPreset } from '@/core/presets'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { ReferenceOutcome } from '@/features/shared/reference-outcome'
import { captureGenerationFrame } from '@/lib/api/generations'
import { linkGenerationFile } from '@/lib/api/uploads'

import { addBlockReason, referenceRoom } from './reference-rules'
import { useGeneratorStore } from './store/store'

/** Captures a frame of a finished video and arms it as the start frame. */
export async function captureFrameAt(
  record: GenerationRecord,
  at: 'first' | 'last',
): Promise<UploadItem> {
  const upload = await captureGenerationFrame(record.id, at)
  const store = useGeneratorStore.getState()

  if (store.tab !== 'frames') {
    store.setTab('frames')
  }

  store.setFrame('start', upload)

  return upload
}

/** Last frame alias, the path the generator use button takes. */
function captureRecordFrame(record: GenerationRecord): Promise<UploadItem> {
  return captureFrameAt(record, 'last')
}

export interface LinkedReference {
  upload: UploadItem
  outcome: ReferenceOutcome
}

/**
 * Adds one upload to the video references and shows their tab.
 * The tab changes only when the draft does.
 */
function attachVideoReference(upload: UploadItem): LinkedReference {
  const store = useGeneratorStore.getState()

  if (store.references.includes(upload.id)) {
    store.upsertUploads([upload])

    return { upload, outcome: 'already-attached' }
  }

  const preset = getPreset(store.presetId)
  const room = referenceRoom({ preset, ...pick(store, ['references', 'uploadsById']) })

  if (!isNil(addBlockReason({ kind: upload.kind, room, preset }))) {
    return { upload, outcome: 'blocked' }
  }

  if (store.tab !== 'references') {
    store.setTab('references')
  }

  store.addReferences([upload])

  return { upload, outcome: 'added' }
}

/** Links a finished video and adds it as a reference. */
export async function linkRecordReference(
  record: GenerationRecord,
  versionId?: string,
): Promise<LinkedReference> {
  return attachVideoReference(await linkGenerationFile({ generationId: record.id, versionId }))
}

/** Links a finished video, or one of its versions, as the clip to edit. */
export async function linkRecordEdit(
  record: GenerationRecord,
  versionId?: string,
): Promise<UploadItem> {
  const upload = await linkGenerationFile({ generationId: record.id, versionId })
  const store = useGeneratorStore.getState()

  if (store.tab !== 'edit') {
    store.setTab('edit')
  }

  store.setEditSource(upload)

  return upload
}

/** Applies a record to the tab that was active at the call. */
export async function applyRecordToGenerator(
  record: GenerationRecord,
  versionId?: string,
): Promise<ReferenceOutcome> {
  const { tab } = useGeneratorStore.getState()

  if (tab === 'edit') {
    await linkRecordEdit(record, versionId)

    return 'added'
  }

  if (tab === 'frames') {
    await captureRecordFrame(record)

    return 'added'
  }

  const linked = await linkRecordReference(record, versionId)

  return linked.outcome
}
