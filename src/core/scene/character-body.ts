import { isEqual } from 'lodash-es'
import { z } from 'zod'

import { BodyBuildSchema } from './body-build'
import {
  type BodyPose,
  BodyPoseSchema,
  POSE_LIMBS,
  poseFromNumbers,
  poseNumbers,
} from './body-pose'
import { actedShape } from './face-acting'
import { FACE_SHAPES } from './face-shapes'
import { curveAt, keyAt, keysAround, segmentOf } from './key-track'
import { type FaceWeights, FaceWeightsSchema } from './scene-preset'
import { keyedSoft } from './soft-keys'
import { SpeechSchema } from './speech'
import { dotVec, slerpVec, unitVec } from './vector'

/** Not an id of any object. */
export const LOOK_AT_CAMERA = 'camera'

export const MAX_BODY_KEYS = 200

const PoseKeySchema = z.object({ at: z.number().min(0).max(1), pose: BodyPoseSchema })
const FaceKeySchema = z.object({ at: z.number().min(0).max(1), weights: FaceWeightsSchema })

export type PoseKey = z.infer<typeof PoseKeySchema>

/** Live face motion on top of the face keys, so someone can be angry and talk. */
export const FACE_LOOPS = ['none', 'talk', 'laugh', 'sob', 'chew', 'dart'] as const

export type FaceLoop = (typeof FACE_LOOPS)[number]

/** What only mannequins have: a posed skeleton and a face, both with keys. */
export const CharacterBodySchema = z.object({
  poseKeys: z.array(PoseKeySchema).min(1).max(MAX_BODY_KEYS),
  faceKeys: z.array(FaceKeySchema).min(1).max(MAX_BODY_KEYS),
  faceLoop: z.enum(FACE_LOOPS),
  isBlinking: z.boolean(),

  /** Fat and muscle of each part. Without it the person is average. */
  build: BodyBuildSchema.optional(),

  /** How loose the skin is: 0 is firm, 1 is jelly. */
  softness: z.number().min(0).max(1).optional(),

  /** Breathes, sways and moves in a flowing way. On unless it is switched off. */
  isAlive: z.boolean().optional(),

  /** Walks on the spot, so the feet slide back instead of holding the body. */
  isTreadmill: z.boolean().optional(),

  /** Takes the steps between two poses that nobody made a key for, such as over the knees. */
  isBridged: z.boolean().optional(),

  /** What the eyes and the head stay on: `LOOK_AT_CAMERA` or the id of an object. */
  lookAt: z.string().max(80).optional(),

  /** Moves the mouth to a voice, on top of everything else. */
  speech: SpeechSchema.optional(),
})

export type CharacterBody = z.infer<typeof CharacterBodySchema>

/** Below this the straight curve between two directions passes too close to the joint. */
const WIDE_SWING = -0.2

/** Pose at one moment. A body with one key returns that exact pose. */
export function poseAt(body: CharacterBody, at: number): BodyPose {
  const { poseKeys } = body
  const { from, to, share } = segmentOf(poseKeys, at)

  if (from === to || share === 1) {
    return to.pose
  }

  const pose = poseFromNumbers(
    curveAt({
      at,
      keys: keysAround(poseKeys, at).map((key) => {
        return [key.at, poseNumbers(key.pose)]
      }),
    }),
  )

  for (const limb of POSE_LIMBS) {
    const start = unitVec(from.pose.limbs[limb])
    const end = unitVec(to.pose.limbs[limb])

    if (dotVec(start, end) < WIDE_SWING) {
      pose.limbs[limb] = slerpVec(start, end)(share * share * (3 - 2 * share))
    }
  }

  return pose
}

interface FaceTimes {
  at: number
  clipSeconds: number
}

/** Keys that can still be felt at a moment. Early eyes and late lips reach past the nearest two. */
const KEYS_AROUND = 3

/** Face from the keys, with the timing of a real one. */
export function actedFace(body: CharacterBody, times: FaceTimes): FaceWeights {
  const { faceKeys } = body
  const { at, clipSeconds } = times
  const [first, second] = faceKeys

  if (first && !second) {
    return first.weights
  }

  const next = faceKeys.findIndex((key) => {
    return key.at >= at
  })

  const middle = next === -1 ? faceKeys.length : next

  const keys = faceKeys
    .slice(Math.max(0, middle - KEYS_AROUND), middle + KEYS_AROUND)
    .map((key) => {
      return { seconds: key.at * clipSeconds, weights: key.weights }
    })

  const weights: FaceWeights = keyedSoft(faceKeys, times)

  for (const shape of FACE_SHAPES) {
    const weight = actedShape({ keys, seconds: at * clipSeconds }, shape)

    if (weight > 0.001) {
      weights[shape] = weight
    }
  }

  return weights
}

/** What the sliders show and change: on a key exactly that key, between keys the blend. */
export function keyedFace(body: CharacterBody, times: FaceTimes): FaceWeights {
  return keyAt(body.faceKeys, times.at)?.weights ?? actedFace(body, times)
}

const LEG_LIMBS = ['thigh_l', 'calf_l', 'thigh_r', 'calf_r'] as const

/** True when the keys already move the legs, so walking steps would fight them. */
export function hasOwnSteps(body: CharacterBody): boolean {
  const [first] = body.poseKeys

  return body.poseKeys.some((key) => {
    return LEG_LIMBS.some((limb) => {
      return !isEqual(key.pose.limbs[limb], first?.pose.limbs[limb])
    })
  })
}
