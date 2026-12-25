import 'server-only'

import { compact, isEmpty, isNil, map } from 'lodash-es'

import { maskUploadIds } from '@/core/mask/areas'
import type { SceneDocument } from '@/core/scene/scene-document'
import type { InputSnapshot } from '@/core/schemas/generation-record'
import { inputIds } from '@/core/submit-state'

import { projectsUsing } from '../editor/source-uses'
import { listAllGenerations } from '../repos/generations'
import { listAllImages } from '../repos/images'
import { listAllScenes } from '../repos/scenes'
import { listAllUploadRecords } from '../repos/upload-record'
import { getUpload } from '../repos/uploads'
import { removeUpload } from './uploads'

/** Voice files that a scene still needs, also of people who are hidden, muted or silent right now. */
function voiceIds(scenes: readonly (SceneDocument | undefined)[]): string[] {
  return compact(
    scenes.flatMap((scene) => {
      return scene?.objects.map((object) => {
        return object.body?.speech?.audioId
      })
    }),
  )
}

function snapshotScenes(snapshot: InputSnapshot | undefined): (SceneDocument | undefined)[] {
  return Object.values(snapshot ?? {}).map((item) => {
    return item.scene?.settings?.document
  })
}

/**
 * Every upload that something still needs: inputs of runs, and voices of saved 3D scenes,
 * of scenes that a run keeps to be opened again, and of clips that a new run can still use.
 * Throws when a record cannot be read, since that one may use anything.
 */
async function referencedUploadIds(): Promise<Set<string>> {
  const [generations, images, scenes, uploads] = await Promise.all([
    listAllGenerations(),
    listAllImages(),
    listAllScenes(),
    listAllUploadRecords(),
  ])

  const runs = [...generations, ...images]

  return new Set([
    ...generations.flatMap((record) => {
      return inputIds(record.input)
    }),
    ...images.flatMap((record) => {
      return maskUploadIds(record.input)
    }),
    ...voiceIds(map(scenes, 'document')),
    ...voiceIds(
      runs.flatMap((record) => {
        return snapshotScenes(record.inputsSnapshot)
      }),
    ),
    ...voiceIds(
      uploads.map((upload) => {
        return upload.scene?.settings?.document
      }),
    ),
  ])
}

/** True while a run, a 3D scene or a 3D clip still needs the upload. */
export async function isUploadReferenced(id: string): Promise<boolean> {
  return (await referencedUploadIds()).has(id)
}

/** A project that can not be read may use it too. */
async function isOnTimeline(id: string): Promise<boolean> {
  const { projects, isComplete } = await projectsUsing({ uploadIds: [id], recordIds: [] })

  return !isComplete || !isEmpty(projects)
}

async function removeWhenUnused(id: string): Promise<void> {
  if ((await isUploadReferenced(id)) || (await isOnTimeline(id))) {
    return
  }

  const upload = await getUpload(id)

  if (!isNil(upload)) {
    await removeUpload(id)
  }
}

/**
 * Deletes uploads that no remaining record, 3D scene or timeline project uses. Best effort
 * per id. An upload stays when nobody can tell whether it is used. It is still in the
 * uploads list. Deleting a file by hand does not go through here.
 */
export async function removeUnreferencedUploads(ids: readonly string[]): Promise<void> {
  for (const id of new Set(ids)) {
    try {
      await removeWhenUnused(id)
    } catch (error) {
      console.warn('[unplatform-ai] upload cleanup failed', id, error)
    }
  }
}
