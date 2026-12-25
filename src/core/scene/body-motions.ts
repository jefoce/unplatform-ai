import type { BodyPose } from './body-pose'
import { gaitPose, RUN, WALK } from './gait'
import {
  breath,
  BUCKLE,
  clap,
  crossedFists,
  CROUCH,
  gesture,
  groove,
  handToHeart,
  headHold,
  headTurn,
  named,
  REACH_DOWN,
  wavePose,
} from './motion-poses'
import { arms, change, FLAT_HAND, GRIP, STANDING } from './pose-builder'

/** Limbs each part of the body takes over. */
export const PART_LIMBS = {
  all: /./,
  arms: /arm|hand/,
  'right-arm': /(arm|hand)_r$/,
  head: /^$/,
} as const

/** What a motion takes over. The rest of the body keeps its pose, so a sitting person can wave. */
export type MotionPart = keyof typeof PART_LIMBS

export type MotionStep = [share: number, pose: BodyPose]

/** Ready movement. It becomes normal pose keys, so every moment stays editable. */
export interface BodyMotion {
  id: string
  title: string
  part: MotionPart

  /** Length of one round. */
  seconds: number
  isLoop: boolean
  steps: MotionStep[]

  /** The step that shows the motion best in a picture. */
  coverStep: number

  /** Steps that go nowhere. */
  isTreadmill?: boolean
}

function gaitSteps(style: typeof WALK): MotionStep[] {
  return Array.from({ length: 9 }, (_value, index) => {
    const cycle = index / 8

    return [cycle, gaitPose({ base: STANDING, style, cycle, strength: 1 })]
  })
}

type MotionRow = [id: string, title: string, seconds: number, coverStep?: number]

function loop([id, title, seconds, coverStep = 0]: MotionRow, poses: BodyPose[]): BodyMotion {
  const steps = [...poses, poses[0] ?? STANDING].map((pose, index): MotionStep => {
    return [index / poses.length, pose]
  })

  return { id, title, seconds, steps, coverStep, part: 'all', isLoop: true }
}

/** The cover is the step after the start unless the row names another one. */
function once([id, title, seconds, coverStep = 1]: MotionRow, steps: MotionStep[]): BodyMotion {
  return { id, title, seconds, steps, coverStep, part: 'all', isLoop: false }
}

export const BODY_MOTIONS: readonly BodyMotion[] = [
  loop(['idle', 'Breathe', 3.2], [breath(0), breath(1)]),
  {
    ...loop(['walk', 'Walk on the spot', 1.1], []),
    steps: gaitSteps(WALK),
    coverStep: 1,
    isTreadmill: true,
  },
  {
    ...loop(['run', 'Run on the spot', 0.68], []),
    steps: gaitSteps(RUN),
    coverStep: 1,
    isTreadmill: true,
  },
  { ...loop(['wave', 'Wave', 0.7], [wavePose(-0.3), wavePose(0.45)]), part: 'right-arm' },
  { ...loop(['clap', 'Clap', 0.5], [clap(0), clap(0.55)]), part: 'arms', coverStep: 1 },
  {
    ...loop(
      ['gesture', 'Talk with hands', 3],
      [
        gesture([-0.2, 0.1, 1], [-0.1, -0.3, 1]),
        gesture([0.35, 0.2, 0.9], [-0.3, 0.35, 0.9]),
        gesture([-0.1, -0.4, 1], [0.45, 0.25, 0.85]),
        gesture([0.1, 0.45, 0.85], [0.05, 0, 1]),
      ],
    ),
    part: 'arms',
    coverStep: 1,
  },
  {
    ...loop(['nod', 'Nod yes', 0.8, 1], [headTurn([-6, 0, 0]), headTurn([18, 0, 0])]),
    part: 'head',
  },
  {
    ...loop(['shake', 'Shake no', 0.9, 1], [headTurn([2, 26, 0]), headTurn([2, -26, 0])]),
    part: 'head',
  },
  {
    ...loop(
      ['look-around', 'Look around', 4],
      [headTurn([0, 0, 0]), headTurn([-4, 55, 0]), headTurn([4, 0, 0]), headTurn([-8, -55, 0])],
    ),
    part: 'head',
    coverStep: 1,
  },
  loop(['dance', 'Dance', 1], [groove(1), groove(-1)]),
  loop(['fists', 'Fist groove', 1.1], [crossedFists(1), crossedFists(-1)]),
  loop(['head-hold', 'Hands to head', 2.6], [headHold(1), headHold(0), headHold(-1), headHold(0)]),
  once(
    ['to-heart', 'Hand to heart', 2, 2],
    [
      [0, STANDING],
      [0.4, handToHeart(0)],
      [0.75, handToHeart(1)],
      [1, handToHeart(0.94)],
    ],
  ),
  once(
    ['jump', 'Jump', 1.4, 2],
    [
      [0, STANDING],
      [0.28, CROUCH],
      [0.52, named('jump')],
      [0.76, CROUCH],
      [1, STANDING],
    ],
  ),
  once(
    ['punch', 'Punch', 0.9],
    [
      [0, named('guard')],
      [0.4, named('punch')],
      [1, named('guard')],
    ],
  ),
  once(
    ['kick', 'Kick', 1.1],
    [
      [0, named('guard')],
      [0.45, named('kick')],
      [1, named('guard')],
    ],
  ),
  once(
    ['throw', 'Throw', 1.3],
    [
      [0, STANDING],
      [0.45, named('throw')],
      [0.65, change(named('punch'), { right: FLAT_HAND, left: GRIP })],
      [1, STANDING],
    ],
  ),
  once(
    ['pick-up', 'Pick up', 2.2],
    [
      [0, STANDING],
      [0.45, REACH_DOWN],
      [0.55, REACH_DOWN],
      [1, named('carry')],
    ],
  ),
  once(
    ['bow', 'Bow', 2],
    [
      [0, STANDING],
      [0.4, named('bow')],
      [0.6, named('bow')],
      [1, STANDING],
    ],
  ),
  once(
    ['sit-down', 'Sit down', 1.4, 2],
    [
      [0, STANDING],
      [0.5, change(CROUCH, { limbs: arms([0.2, -0.9, 0.3], [0, -0.7, 0.7]) })],
      [1, named('sit')],
    ],
  ),
  once(
    ['stand-up', 'Stand up', 1.4],
    [
      [0, named('sit')],
      [0.45, change(CROUCH, { limbs: arms([0.2, -0.9, 0.3], [0, -0.7, 0.7]) })],
      [1, STANDING],
    ],
  ),
  once(
    ['kneel-down', 'Kneel down', 1.6],
    [
      [0, STANDING],
      [0.6, named('one-knee')],
      [1, named('kneel')],
    ],
  ),
  once(
    ['fall', 'Fall down', 1.5, 2],
    [
      [0, STANDING],
      [0.4, BUCKLE],
      [0.8, named('fallen')],
      [1, named('fallen')],
    ],
  ),
]
