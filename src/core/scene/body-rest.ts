import type { BodyBuild } from './body-build'
import { armDepth, restedArms, type RestedParams } from './body-contact'
import type { BodyPose } from './body-pose'
import { freeLegs, legDepth } from './leg-contact'

/**
 * A body that goes through itself nowhere: legs around each other and out of the belly,
 * arms on the skin, on the legs and on each other. A clean pose comes back unchanged.
 */
export function restingBody(pose: BodyPose, build?: BodyBuild): BodyPose {
  return restedArms({ pose: freeLegs({ pose, build }), build, moving: 'left' })
}

const OTHER = { left: 'right', right: 'left' } as const

/** Skin gives way this much without anyone seeing it. */
const HARDLY = 0.004

/**
 * For a pose that stands still. Limbs that hardly press on each other stay exactly where
 * they are, so a pose looks the same each time it is saved and shown. `moving` is the side
 * in the hand of the user, which gives way for the other one.
 */
export function heldBody(params: RestedParams): BodyPose {
  const { pose, build, moving } = params

  if (armDepth(pose, build) < HARDLY && legDepth(pose, build) < HARDLY) {
    return pose
  }

  const held = restedArms({ pose: freeLegs({ pose, build, moving }), build, moving })

  if (armDepth(held, build) < HARDLY) {
    return held
  }

  // One arm alone finds no room. Now the other one gives way too, once and for all.
  return restedArms({ pose: held, build, moving: OTHER[moving] })
}
