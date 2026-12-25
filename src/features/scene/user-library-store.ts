import { toast } from 'sonner'
import { create } from 'zustand'

import type { BodyPose } from '@/core/scene/body-pose'
import type { FaceWeights } from '@/core/scene/scene-preset'
import {
  EMPTY_LIBRARY,
  nextTitle,
  type SavedKind,
  type UserLibrary,
  UserLibrarySchema,
} from '@/core/scene/user-library'
import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

/** Poses and expressions the user saved on this computer. */
export const useUserLibrary = create<UserLibrary>(() => {
  return readLocal(STORAGE_KEYS.sceneLibrary, UserLibrarySchema).value ?? EMPTY_LIBRARY
})

function save(change: Partial<UserLibrary>): void {
  const next = { ...useUserLibrary.getState(), ...change }

  if (!UserLibrarySchema.safeParse(next).success) {
    toast.error('Your library is full. Delete something first')

    return
  }

  if (!writeLocal(STORAGE_KEYS.sceneLibrary, next)) {
    toast.error('There is no room left in the browser storage')

    return
  }

  useUserLibrary.setState(next)
}

export function savePose(pose: BodyPose): void {
  const { poses } = useUserLibrary.getState()
  const title = nextTitle('Pose', poses)

  save({ poses: [{ type: 'pose', id: crypto.randomUUID(), title, pose }, ...poses] })
}

export function saveExpression(weights: FaceWeights): void {
  const { expressions } = useUserLibrary.getState()
  const title = nextTitle('Face', expressions)

  save({
    expressions: [{ type: 'expression', id: crypto.randomUUID(), title, weights }, ...expressions],
  })
}

export function deleteSaved(kind: SavedKind, id: string): void {
  save({
    [kind]: useUserLibrary.getState()[kind].filter((item) => {
      return item.id !== id
    }),
  })
}
