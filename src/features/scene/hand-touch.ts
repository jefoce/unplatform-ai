import { Matrix4, Vector3 } from 'three'

import type { FaceWeights } from '@/core/scene/scene-preset'
import type { FingerTips, SkinTouch } from '@/core/scene/skin-field'

import { vecOf } from './joint-edits'
import type { Rig } from './rig'

const HEAD_MIDDLE = new Vector3(0, 1.53, 0.05)

/** Hands further away than this cannot reach the skin. */
const NEAR_HEAD = 0.36

/** Bones end at the last joint, a fingertip is this much longer. */
const TIP_METERS = 0.022

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const
const TIP_RADIUS = 0.0095
const PALM_RADIUS = 0.032

function fingerTip(rig: Rig, finger: string): Vector3 {
  const end = rig.place(finger.replace('#', '03'))

  const along = end
    .clone()
    .sub(rig.place(finger.replace('#', '02')))
    .normalize()

  return end.clone().addScaledVector(along, TIP_METERS)
}

/** Turn and place of the head, from the resting head to where it is now. */
export function headMatrix(rig: Rig, into: Matrix4): Matrix4 {
  const rest = rig.restPlace('head')

  return into
    .makeRotationFromQuaternion(rig.turned('head'))
    .setPosition(rig.place('head'))
    .multiply(new Matrix4().makeTranslation(-rest.x, -rest.y, -rest.z))
}

interface HandsOnHead {
  touches: SkinTouch[]
  tips: FingerTips
}

/** Everything of both hands that is close to the face, on the resting head. */
export function handsOnHead(rig: Rig, head: Matrix4): HandsOnHead {
  const back = head.clone().invert()
  const result: HandsOnHead = { touches: [], tips: { left: null, right: null } }

  for (const side of ['l', 'r'] as const) {
    const wrist = rig.place(`hand_${side}`)
    const knuckle = rig.place(`middle_01_${side}`)
    const palm = wrist.clone().lerp(knuckle, 0.62).applyMatrix4(back)

    if (palm.distanceTo(HEAD_MIDDLE) > NEAR_HEAD) {
      continue
    }

    const tips = FINGERS.map((finger) => {
      return vecOf(fingerTip(rig, `${finger}_#_${side}`).applyMatrix4(back))
    })

    const name = side === 'l' ? 'left' : 'right'

    result.tips[name] = tips[1] ?? null

    result.touches.push(
      { center: vecOf(palm), radius: PALM_RADIUS },
      ...tips.map((center) => {
        return { center, radius: TIP_RADIUS }
      }),
    )
  }

  return result
}

/** A finger that holds skin does not push it away as well. */
export function isHolding(face: FaceWeights): boolean {
  return Object.entries(face).some(([name, weight]) => {
    return name.startsWith('grip') && Math.abs(weight) > 0.02
  })
}
