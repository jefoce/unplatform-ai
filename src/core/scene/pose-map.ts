import type { PoseJoint } from './body-pose'
import type { Vec3 } from './camera-moves'

/** Where one of the 18 pose points sits: on a joint, moved by an offset in the joint's own turn. */
interface PosePoint {
  joint: PoseJoint
  offset?: Vec3
}

/** The 18 points pose-control models know, in their usual order. */
export const POSE_POINTS: readonly PosePoint[] = [
  { joint: 'head', offset: [0, 0.05, 0.12] },
  { joint: 'neck_01', offset: [0, -0.06, 0] },
  { joint: 'upperarm_r' },
  { joint: 'lowerarm_r' },
  { joint: 'hand_r' },
  { joint: 'upperarm_l' },
  { joint: 'lowerarm_l' },
  { joint: 'hand_l' },
  { joint: 'thigh_r' },
  { joint: 'calf_r' },
  { joint: 'foot_r' },
  { joint: 'thigh_l' },
  { joint: 'calf_l' },
  { joint: 'foot_l' },
  { joint: 'head', offset: [-0.033, 0.085, 0.095] },
  { joint: 'head', offset: [0.033, 0.085, 0.095] },
  { joint: 'head', offset: [-0.075, 0.065, 0.01] },
  { joint: 'head', offset: [0.075, 0.065, 0.01] },
]

type Limb = [from: number, to: number]

/** Lines between the points. The color of a line is the color with the same index. */
export const POSE_LINES: readonly Limb[] = [
  [1, 2],
  [1, 5],
  [2, 3],
  [3, 4],
  [5, 6],
  [6, 7],
  [1, 8],
  [8, 9],
  [9, 10],
  [1, 11],
  [11, 12],
  [12, 13],
  [1, 0],
  [0, 14],
  [14, 16],
  [0, 15],
  [15, 17],
]

export const POSE_COLORS: readonly number[] = [
  0xff0000, 0xff5500, 0xffaa00, 0xffff00, 0xaaff00, 0x55ff00, 0x00ff00, 0x00ff55, 0x00ffaa,
  0x00ffff, 0x00aaff, 0x0055ff, 0x0000ff, 0x5500ff, 0xaa00ff, 0xff00ff, 0xff00aa, 0xff0055,
]
