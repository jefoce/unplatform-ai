import { type BodyMotion, type MotionPart, type MotionStep, PART_LIMBS } from './body-motions'
import { type BodyPose, POSE_LIMBS } from './body-pose'
import { type CharacterBody, poseAt, type PoseKey } from './character-body'
import { SAME_MOMENT, withKey } from './key-track'
import { change } from './pose-builder'

const EASE_IN_SECONDS = 0.25
const LEAST_ROOM_SECONDS = 0.3

interface TakePartParams {
  base: BodyPose
  pose: BodyPose
  part: MotionPart
}

/** Puts the moving part of `pose` on top of `base`. */
function takePart(params: TakePartParams): BodyPose {
  const { base, pose, part } = params

  if (part === 'all') {
    return pose
  }

  if (part === 'head') {
    return change(base, { turns: { neck_01: pose.turns.neck_01, head: pose.turns.head } })
  }

  const isBoth = part === 'arms'
  const left = isBoth ? pose.hands.left : base.hands.left

  const taken = POSE_LIMBS.filter((limb) => {
    return PART_LIMBS[part].test(limb)
  })

  return change(base, {
    limbs: Object.fromEntries(
      taken.map((limb) => {
        return [limb, pose.limbs[limb]]
      }),
    ),
    twists: Object.fromEntries(
      taken.map((limb) => {
        return [limb, pose.twists[limb] ?? 0]
      }),
    ),
    left,
    right: pose.hands.right,
  })
}

interface ApplyMotionParams {
  body: CharacterBody
  motion: BodyMotion

  /** Where the motion starts. Earlier keys stay. */
  at: number
  clipSeconds: number
}

/** Times and poses of the motion from its start to the end of the clip, in seconds. */
function motionSteps(motion: BodyMotion, available: number): MotionStep[] {
  const { steps, isLoop } = motion

  if (!isLoop) {
    const seconds = Math.min(motion.seconds, available)

    return steps.map(([share, pose]) => {
      return [share * seconds, pose]
    })
  }

  const rounds = Math.max(1, Math.round(available / motion.seconds))
  const seconds = available / rounds

  return Array.from({ length: rounds }).flatMap((_value, round) => {
    // A round starts on the last step of the one before.
    return steps.slice(Math.min(1, round)).map(([share, pose]): MotionStep => {
      return [(round + share) * seconds, pose]
    })
  })
}

/** Writes the motion as pose keys from `at` on. A loop fills the rest of the clip. */
export function applyMotion(params: ApplyMotionParams): CharacterBody {
  const { body, motion, clipSeconds } = params

  // A motion started at the very end would have no room, so it starts over.
  const isAtEnd = params.at > 1 - LEAST_ROOM_SECONDS / clipSeconds
  const start = isAtEnd ? 0 : params.at
  const base = poseAt(body, start)

  const kept = body.poseKeys.filter((key) => {
    return start > 0 && key.at < start - SAME_MOMENT
  })

  // A motion that starts later blends in from the pose of that moment.
  let poseKeys: PoseKey[] = kept
  let lead = 0

  if (start > 0) {
    lead = Math.min(EASE_IN_SECONDS, ((1 - start) * clipSeconds) / 4)
    poseKeys = [...kept, { at: start, pose: base }]
  }

  const available = (1 - start) * clipSeconds - lead

  for (const [seconds, pose] of motionSteps(motion, available)) {
    poseKeys = withKey(poseKeys, {
      at: Math.min(1, start + (lead + seconds) / clipSeconds),
      pose: takePart({ base, pose, part: motion.part }),
    })
  }

  // Waving while walking on the spot keeps walking. A motion of the whole body decides anew.
  if (motion.part !== 'all') {
    return { ...body, poseKeys }
  }

  return { ...body, poseKeys, isTreadmill: motion.isTreadmill }
}
