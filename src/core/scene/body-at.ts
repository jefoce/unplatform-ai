import { clamp, map } from 'lodash-es'

import { restingArms } from './body-contact'
import type { BodyPose } from './body-pose'
import { floorRaise } from './body-reach'
import { heldBody, restingBody } from './body-rest'
import type { Vec3 } from './camera-moves'
import { type CharacterBody, hasOwnSteps, poseAt } from './character-body'
import { type Flight, flightAt } from './flight'
import { type FootLifts, footLifts, grounded, type GroundedPose } from './footing'
import { gaitPose, RUN, RUN_SPEED, WALK } from './gait'
import { lookTo } from './gaze'
import { withinJoints } from './joint-limits'
import { airborne, jumpPose } from './jump-pose'
import { freeLegs } from './leg-contact'
import { flowingPose, personSeed, weightSway, withLife } from './living-pose'
import { type ClipMoment, transformAt } from './object-motion'
import { movedSoFar, speedAt } from './object-travel'
import { bridged } from './pose-bridge'
import type { ObjectTransform, SceneObject } from './scene-object'
import { seenFrom } from './shape-reach'
import { subVec } from './vector'

const FULL_STEP_SPEED = 0.5

/** Slower than this a person still shifts their weight over standing feet. */
const TRAVEL_SPEED = 0.35

interface WalkingParams {
  object: SceneObject
  pose: BodyPose
  moment: ClipMoment
}

/** Someone who jumps from a stand does not step while they bend and land. */
function isBracing(flight: Flight | null): boolean {
  if (!flight) {
    return false
  }

  const { seconds, start, end, isRunIn, isRunOut } = flight

  return (seconds < start && !isRunIn) || (seconds > end && !isRunOut)
}

/** The jump of a person whose keys do not move the legs themselves. */
function jumpOf(object: SceneObject, moment: ClipMoment): Flight | null {
  const flight = flightAt(object, moment)

  if (flight?.to.way !== 'jump' || !object.body || hasOwnSteps(object.body)) {
    return null
  }

  return flight
}

/** Steps on top of the pose when the person travels and the keys do not move the legs. */
function withSteps(params: WalkingParams): BodyPose {
  const { object, pose, moment } = params
  const speed = speedAt(object, moment)
  const flight = jumpOf(object, moment)

  if (speed === 0 || !object.body || hasOwnSteps(object.body) || isBracing(flight)) {
    return pose
  }

  const isRunning = speed > RUN_SPEED
  const style = isRunning ? RUN : WALK

  return gaitPose({
    style,
    base: pose,
    cycle: movedSoFar(object, moment).travel / style.strideMeters,
    strength: Math.min(1, speed / FULL_STEP_SPEED),
  })
}

interface BodyAtParams {
  object: SceneObject
  body: CharacterBody
  moment: ClipMoment

  /** Place in the scene the person looks at. */
  look?: Vec3 | null
}

/** How much the feet hold the body. Steps on the spot and through the scene slide on purpose. */
function footHold(params: BodyAtParams): number {
  const { object, body, moment } = params

  if (body.isTreadmill === true) {
    return 0
  }

  const flight = flightAt(object, moment)

  if (isBracing(flight)) {
    return 1
  }

  if (flight) {
    return 1 - airborne(flight)
  }

  return Math.max(0, 1 - speedAt(object, moment) / TRAVEL_SPEED)
}

/** People take the weight off a foot before they lift it and put it back after it lands. */
const UNLOAD_SECONDS = [-0.13, -0.065, 0, 0.065, 0.13]

function liftsAround(body: CharacterBody, moment: ClipMoment): FootLifts {
  const lifts = UNLOAD_SECONDS.map((ahead) => {
    const at = clamp((moment.seconds + ahead) / moment.clipSeconds, 0, 1)

    return footLifts(poseAt(body, at))
  })

  return {
    left: Math.max(...map(lifts, 'left')),
    right: Math.max(...map(lifts, 'right')),
  }
}

/** Exactly the keys, for posing by hand. The body stands where it does in the clip. */
export function posedBody(params: BodyAtParams): GroundedPose {
  const { moment } = params
  const body = bridged(params.body, moment.clipSeconds)
  const pose = heldBody({ pose: poseAt(body, moment.at), build: body.build, moving: 'left' })
  const [first] = body.poseKeys

  if (!first || body.isAlive === false || body.poseKeys.length === 1) {
    return { pose, offset: [0, 0, 0] }
  }

  const { offset } = grounded({
    pose,
    base: first.pose,
    sway: [0, 0, 0],
    lifts: liftsAround(body, moment),
    strength: footHold(params),
  })

  return { pose, offset }
}

/** The person of a moment with the head and the eyes on what they look at. */
export function lookingBody(params: BodyAtParams, placed: GroundedPose): GroundedPose {
  const { object, body, moment, look } = params

  if (!look) {
    return placed
  }

  const { pose, offset } = placed
  const { position, turnDeg, scale } = movedBy(transformAt(object, moment), offset)
  const [x, y, z] = seenFrom(turnDeg, subVec(look, position))
  const raise = floorRaise(pose, body.build) + pose.lift

  const gaze = lookTo({
    pose,
    target: [x / scale[0], y / scale[1] - raise, z / scale[2]],
    seconds: moment.seconds,
    seed: personSeed(object.id),
  })

  return { ...gaze, offset }
}

/** A person at a moment of the clip, with everything a body does by itself. */
function movingBody(params: BodyAtParams): GroundedPose {
  const { object, moment } = params
  const body = bridged(params.body, moment.clipSeconds)
  const [first] = body.poseKeys
  let stepped = withSteps({ object, pose: flowingPose(body, moment), moment })
  const jump = jumpOf(object, moment)

  if (jump) {
    stepped = jumpPose(stepped, jump)
  }

  if (!first || body.isAlive === false) {
    return { pose: restingBody(stepped, body.build), offset: [0, 0, 0] }
  }

  const life = { body, seconds: moment.seconds, seed: personSeed(object.id) }

  const settled = grounded({
    pose: freeLegs({ pose: withinJoints(withLife(stepped, life)), build: body.build }),
    base: first.pose,
    sway: weightSway(life),
    lifts: liftsAround(body, moment),
    strength: footHold(params),
  })

  return { ...settled, pose: restingArms(settled.pose, body.build) }
}

/** A single shot shows exactly the pose, so nobody is caught mid-breath. */
interface BodyOfParams extends BodyAtParams {
  isStill: boolean
}

interface KnownBody {
  body: CharacterBody
  moment: ClipMoment
  isStill: boolean
  placed: GroundedPose
}

/** The last body of every person. Whoever looks at them needs the same one again. */
const knownBodies = new WeakMap<SceneObject, KnownBody>()

function isKnown(known: KnownBody, params: BodyOfParams): boolean {
  const { body, moment, isStill } = params

  return (
    known.body === body &&
    known.isStill === isStill &&
    known.moment.at === moment.at &&
    known.moment.clipSeconds === moment.clipSeconds
  )
}

/** The body as it is saved, before it looks at anything. */
export function bodyOf(params: BodyOfParams): GroundedPose {
  const { object, body, moment, isStill } = params
  const known = knownBodies.get(object)

  if (known && isKnown(known, params)) {
    return known.placed
  }

  let placed: GroundedPose

  if (isStill) {
    const pose = heldBody({ pose: poseAt(body, moment.at), build: body.build, moving: 'left' })

    placed = { pose, offset: [0, 0, 0] }
  } else {
    placed = movingBody(params)
  }

  knownBodies.set(object, { body, moment, isStill, placed })

  return placed
}

/** Everything a body does by itself, and the look on top. */
export function livingBody(params: BodyAtParams): GroundedPose {
  return lookingBody(params, bodyOf({ ...params, isStill: false }))
}

/** Moves a place in the scene by an offset in the space of the person. */
export function movedBy(transform: ObjectTransform, offset: Vec3): ObjectTransform {
  const { position, turnDeg, scale } = transform
  const angle = (turnDeg[1] * Math.PI) / 180
  const [x, , z] = [offset[0] * scale[0], 0, offset[2] * scale[2]]

  return {
    ...transform,
    position: [
      position[0] + x * Math.cos(angle) + z * Math.sin(angle),
      position[1],
      position[2] + z * Math.cos(angle) - x * Math.sin(angle),
    ],
  }
}
