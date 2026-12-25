import { isNil } from 'lodash-es'

import type { PoseJoint } from '@/core/scene/body-pose'

const NAMES: Record<string, string> = {
  pelvis: 'Hips',
  spine_01: 'Waist',
  spine_02: 'Belly',
  spine_03: 'Chest',
  neck_01: 'Neck',
  head: 'Head',
  clavicle: 'Shoulder blade',
  upperarm: 'Upper arm',
  lowerarm: 'Forearm',
  hand: 'Hand',
  thigh: 'Thigh',
  calf: 'Shin',
  foot: 'Foot',
}

export function jointName(joint: PoseJoint): string {
  const side = /_[lr]$/.exec(joint)?.[0]

  if (isNil(side)) {
    return NAMES[joint] ?? joint
  }

  const name = NAMES[joint.slice(0, -2)] ?? joint

  const sideName = side === '_l' ? 'Left' : 'Right'

  return `${sideName} ${name.toLowerCase()}`
}
