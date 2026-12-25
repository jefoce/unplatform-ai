import { create } from 'zustand'

/** Voices of the open scene that are still being made. Saving waits for them. */
interface VoiceWorkState {
  pending: number
}

export const useVoiceWork = create<VoiceWorkState>(() => {
  return { pending: 0 }
})

/** The open scene. Two cards can hold people with the same ids, so an id alone names nobody. */
let session = Symbol('scene')

type VoiceTask = 'add' | 'move'

function keyOf(task: VoiceTask, objectId: string): string {
  return `${task}:${objectId}`
}

/** Newest request of every person in the open scene, one for each task. */
let newest = new Map<string, symbol>()

/** Another scene is open, or none. Answers that are still on their way belong to nobody. */
export function resetVoiceWork(): void {
  session = Symbol('scene')
  newest = new Map()
  useVoiceWork.setState({ pending: 0 })
}

/** The scene a voice was asked for. Taken at the click, before anything has to be waited for. */
export type VoiceSession = typeof session

export function openVoiceSession(): VoiceSession {
  return session
}

interface VoiceWorkParams<T> {
  session: VoiceSession
  task: VoiceTask
  objectId: string
  make: () => Promise<T>

  /** Changes the scene. Never called for a scene or a request that is over. */
  finish: (made: T) => void
}

/** Makes something for one person. The same task asked again for that person replaces it, others do not. */
export async function doVoiceWork<T>(params: VoiceWorkParams<T>): Promise<void> {
  const { task, objectId, make, finish } = params
  const key = keyOf(task, objectId)
  const request = Symbol(key)

  if (params.session !== session) {
    return
  }

  newest.set(key, request)

  useVoiceWork.setState(({ pending }) => {
    return { pending: pending + 1 }
  })

  const isOpen = (): boolean => {
    return params.session === session
  }

  try {
    const made = await make()

    if (isOpen() && newest.get(key) === request) {
      finish(made)
    }
  } catch (error) {
    // Nobody waits for the result any more, so nobody needs its error.
    if (isOpen() && newest.get(key) === request) {
      throw error
    }
  } finally {
    if (isOpen()) {
      useVoiceWork.setState(({ pending }) => {
        return { pending: pending - 1 }
      })
    }
  }
}

/** The person has no voice any more, so none may arrive late. */
export function dropVoiceWork(objectId: string): void {
  newest.delete(keyOf('add', objectId))
  newest.delete(keyOf('move', objectId))
}
