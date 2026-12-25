import { isEmpty, isNil } from 'lodash-es'

import type { BodyPose } from './body-pose'
import { type CharacterBody, keyedFace, MAX_BODY_KEYS } from './character-body'
import { editTrack, keyAt, retimeKey, type Timed, withKey, withoutKey } from './key-track'
import { addKey, removeKey } from './object-edits'
import { keyedPose } from './pose-bridge'
import { MAX_OBJECT_KEYS, type SceneObject } from './scene-object'
import type { FaceWeights } from './scene-preset'

/** What the timeline can key: place in the scene, skeleton, or face. */
export const TRACKS = ['move', 'pose', 'face'] as const

export type Track = (typeof TRACKS)[number]

export function trackKeys(object: SceneObject, track: Track): readonly Timed[] {
  if (track === 'move') {
    return object.keys
  }

  if (track === 'pose') {
    return object.body?.poseKeys ?? []
  }

  return object.body?.faceKeys ?? []
}

type BodyChange = (body: CharacterBody) => CharacterBody

export function changeBody(object: SceneObject, change: BodyChange): SceneObject {
  if (isNil(object.body)) {
    return object
  }

  return { ...object, body: change(object.body) }
}

/** A still body takes the pose for the whole clip, a moving one gets a key at this moment. */
export function setPose(at: number, pose: BodyPose): BodyChange {
  return (body) => {
    return { ...body, poseKeys: editTrack(body.poseKeys, { at, pose }) }
  }
}

export function setFace(at: number, weights: FaceWeights): BodyChange {
  return (body) => {
    return { ...body, faceKeys: editTrack(body.faceKeys, { at, weights }) }
  }
}

interface TrackMoment {
  track: Track
  at: number
  clipSeconds: number
}

function addTrackKey(object: SceneObject, moment: TrackMoment): SceneObject {
  const { track, at } = moment

  if (track === 'move') {
    return addKey(object, moment)
  }

  return changeBody(object, (body) => {
    if (track === 'pose') {
      return { ...body, poseKeys: withKey(body.poseKeys, { at, pose: keyedPose(body, moment) }) }
    }

    return { ...body, faceKeys: withKey(body.faceKeys, { at, weights: keyedFace(body, moment) }) }
  })
}

function removeTrackKey(object: SceneObject, moment: TrackMoment): SceneObject {
  const { track, at } = moment

  if (track === 'move') {
    return removeKey(object, at)
  }

  return changeBody(object, (body) => {
    if (track === 'pose') {
      return { ...body, poseKeys: withoutKey(body.poseKeys, at) }
    }

    return { ...body, faceKeys: withoutKey(body.faceKeys, at) }
  })
}

/** Adds a key at this moment, or removes the one that is there. */
export function toggleKey(object: SceneObject, moment: TrackMoment): SceneObject {
  if (keyAt(trackKeys(object, moment.track), moment.at)) {
    return removeTrackKey(object, moment)
  }

  return addTrackKey(object, moment)
}

interface TrackRetime {
  track: Track
  from: number
  to: number
}

export function retimeTrack(object: SceneObject, change: TrackRetime): SceneObject {
  const { track, from, to } = change

  if (track === 'move') {
    return { ...object, keys: retimeKey({ keys: object.keys, from, to }) }
  }

  return changeBody(object, (body) => {
    if (track === 'pose') {
      return { ...body, poseKeys: retimeKey({ keys: body.poseKeys, from, to }) }
    }

    return { ...body, faceKeys: retimeKey({ keys: body.faceKeys, from, to }) }
  })
}

/** Keeps only the pose or face of this moment. */
export function clearTrack(object: SceneObject, moment: TrackMoment): SceneObject {
  const { track } = moment

  return changeBody(object, (body) => {
    if (track === 'pose') {
      return { ...body, poseKeys: [{ at: 0, pose: keyedPose(body, moment) }] }
    }

    return { ...body, faceKeys: [{ at: 0, weights: keyedFace(body, moment) }] }
  })
}

export function isAnimated(object: SceneObject): boolean {
  return (
    object.loop !== 'none' ||
    !isEmpty(
      TRACKS.filter((track) => {
        return trackKeys(object, track).length > 1
      }),
    )
  )
}

/** True when the scene could no longer be saved. */
export function hasTooManyKeys(object: SceneObject): boolean {
  return (
    object.keys.length > MAX_OBJECT_KEYS ||
    trackKeys(object, 'pose').length > MAX_BODY_KEYS ||
    trackKeys(object, 'face').length > MAX_BODY_KEYS
  )
}
