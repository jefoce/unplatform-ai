import { isEmpty, isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import type { InputSnapshot } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { fetchUploadsByIds, getGeneration } from '@/lib/api/generations'
import { getImage } from '@/lib/api/images'

interface RestoreInputsParams<T> {
  recordId: string
  recordKind: RecordKind
  snapshot: InputSnapshot
  input: T
  uploads: UploadItem[]
}

interface RestoredInputs<T> {
  input: T
  uploads: UploadItem[]
}

async function fullSnapshot(recordId: string, recordKind: RecordKind): Promise<InputSnapshot> {
  if (recordKind === 'image') {
    return (await getImage(recordId)).inputsSnapshot ?? {}
  }

  return (await getGeneration(recordId)).inputsSnapshot
}

/** 3D references whose file was deleted. */
function lostScenes(snapshot: InputSnapshot, uploads: readonly UploadItem[]): string[] {
  const usable = new Set<string>()

  for (const upload of uploads) {
    if (upload.missing !== true) {
      usable.add(upload.id)
    }
  }

  return Object.keys(snapshot).filter((id) => {
    return !isNil(snapshot[id]?.scene) && !usable.has(id)
  })
}

/**
 * Makes deleted 3D references again before an old input is reused, and points the
 * input at the new files. Everything else stays as it was.
 */
export async function restoreInputs<T>(params: RestoreInputsParams<T>): Promise<RestoredInputs<T>> {
  const { recordId, recordKind, snapshot, input, uploads } = params
  const lost = lostScenes(snapshot, uploads)

  if (isEmpty(lost)) {
    return { input, uploads }
  }

  const [{ restoreSceneRefs }, full] = await Promise.all([
    import('@/features/scene/restore-scene-refs'),
    fullSnapshot(recordId, recordKind),
  ])

  const restored = await restoreSceneRefs(full, lost)
  let text = JSON.stringify(input)

  // Ids are UUIDs, so replacing them in the text also covers mentions in the prompt.
  for (const [oldId, upload] of restored) {
    text = text.replaceAll(oldId, upload.id)
  }

  const kept = uploads.filter((upload) => {
    return !restored.has(upload.id)
  })

  return { input: JSON.parse(text) as T, uploads: [...kept, ...restored.values()] }
}

interface SourceInput<T> {
  input: T
  inputsSnapshot?: InputSnapshot
}

interface RestoreSourceParams<T> {
  recordId: string
  recordKind: RecordKind
  source: SourceInput<T>
}

function sceneIdsOf(snapshot: InputSnapshot | undefined): string[] {
  return Object.keys(snapshot ?? {}).filter((id) => {
    return !isNil(snapshot?.[id]?.scene)
  })
}

/** Records without a 3D reference skip every restore step. */
export function hasSceneRefs(snapshot: InputSnapshot | undefined): boolean {
  return !isEmpty(sceneIdsOf(snapshot))
}

/** The input and snapshot of a record with 3D references, ready to run again. */
export async function restoreSource<T>(params: RestoreSourceParams<T>): Promise<SourceInput<T>> {
  const { recordId, recordKind, source } = params
  const { input, inputsSnapshot } = source

  const restored = await restoreInputs({
    recordId,
    recordKind,
    snapshot: inputsSnapshot ?? {},
    input: { input, inputsSnapshot },
    uploads: await fetchUploadsByIds(sceneIdsOf(inputsSnapshot)),
  })

  return restored.input
}
