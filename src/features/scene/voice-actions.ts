import type { SceneObject } from '@/core/scene/scene-object'
import {
  placeTrack,
  secondsFor,
  type Speech,
  SPEECH_SAMPLE_RATE,
  trackOffset,
} from '@/core/scene/speech'
import type { VoiceLine } from '@/core/scene/voice-line'
import type { UploadItem } from '@/core/schemas/upload-item'
import { createSpeech } from '@/lib/api/scene'

import type { SoundFile } from './open-sound'
import { editBody } from './scene-actions'
import { monoVoice, voicePart } from './scene-sound'
import { editObject, editScene, useSceneStore } from './scene-store'
import { doVoiceWork, dropVoiceWork, openVoiceSession, type VoiceSession } from './voice-work'

/** Mouth movement for the part of a file that starts at `from`. */
async function speechFrom(
  voice: SoundFile,
  from: number,
): Promise<Pick<Speech, 'frames' | 'seconds' | 'length'>> {
  const samples = await monoVoice(voice)
  const { frames, seconds } = await createSpeech(voicePart(samples, from))

  return { frames, seconds, length: samples.length / SPEECH_SAMPLE_RATE }
}

/** A voice from a file, or from a typed line that this file says. */
export interface PickedVoice {
  upload: UploadItem
  line?: VoiceLine
}

type PickVoice = () => Promise<PickedVoice>

interface AddVoiceParams {
  session: VoiceSession
  objectId: string

  /** Finds the file, or lets the computer say a typed line first. */
  pick: PickVoice
}

function speechOf(objectId: string): Speech | undefined {
  return useSceneStore.getState().document.objects.find((object) => {
    return object.id === objectId
  })?.body?.speech
}

type MadeSpeech = Pick<
  Speech,
  'audioId' | 'mime' | 'title' | 'line' | 'frames' | 'seconds' | 'length'
>

async function pickedSpeech(pick: PickVoice): Promise<MadeSpeech> {
  const { upload, line } = await pick()
  const { id, mime, originalName } = upload
  const file = { audioId: id, mime }

  return { ...file, ...(await speechFrom(file, 0)), line, title: originalName.slice(0, 200) }
}

/** Gives a person a voice. Whoever was selected at the start gets it, in the scene that was open then. */
export async function addVoice(params: AddVoiceParams): Promise<void> {
  const { session, objectId, pick } = params
  const before = speechOf(objectId)?.audioId

  await doVoiceWork({
    session,
    task: 'add',
    objectId,
    make: () => {
      return pickedSpeech(pick)
    },
    finish: (made) => {
      // Removed, replaced or undone while this one was made.
      if (speechOf(objectId)?.audioId !== before) {
        return
      }

      editObject(objectId, (object) => {
        return withVoice(object, made)
      })

      useSceneStore.setState({ at: 0, isPlaying: true })
    },
  })
}

function withVoice(object: SceneObject, made: MadeSpeech): SceneObject {
  const { body } = object

  if (!body) {
    return object
  }

  // Made-up talking would fight the real words.
  const faceLoop = body.faceLoop === 'talk' ? 'none' : body.faceLoop
  const speech: Speech = { ...made, start: 0, from: 0, strength: body.speech?.strength ?? 1 }

  return { ...object, body: { ...body, faceLoop, speech } }
}

function isAt(speech: Speech | undefined, before: Speech): boolean {
  return (
    speech?.audioId === before.audioId &&
    speech.from === before.from &&
    speech.start === before.start
  )
}

/** Moves the track of a voice. Another part of the file needs another mouth movement. */
export async function moveVoice(objectId: string, offset: number): Promise<void> {
  const before = speechOf(objectId)

  if (!before) {
    return
  }

  const place = placeTrack(offset, {
    length: before.length,
    clipSeconds: useSceneStore.getState().document.format.seconds,
  })

  await doVoiceWork({
    session: openVoiceSession(),
    task: 'move',
    objectId,
    make: async (): Promise<Partial<Speech>> => {
      if (place.from === before.from) {
        return {}
      }

      return speechFrom(before, place.from)
    },
    finish: (made) => {
      editObject(objectId, (object) => {
        const { body } = object

        // The voice may have been changed, removed or moved back in the meantime.
        if (!body?.speech || !isAt(body.speech, before)) {
          return object
        }

        return { ...object, body: { ...body, speech: { ...body.speech, ...made, ...place } } }
      })
    },
  })
}

export function changeStrength(strength: number): void {
  editBody((body) => {
    if (!body.speech) {
      return body
    }

    return { ...body, speech: { ...body.speech, strength } }
  })
}

export function removeVoice(): void {
  const { selectedId } = useSceneStore.getState()

  dropVoiceWork(selectedId ?? '')

  editBody(({ speech: _speech, ...body }) => {
    return body
  })
}

/** Makes the clip long enough for the whole voice and plays it from its beginning. */
export async function fitClipToVoice(objectId: string, speech: Speech): Promise<void> {
  editScene('format', (document) => {
    return { ...document, format: { ...document.format, seconds: secondsFor(speech) } }
  })

  await moveVoice(objectId, Math.max(0, trackOffset(speech)))
}
