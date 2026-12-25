import {
  arm,
  arms,
  back,
  FIST,
  FLAT_HAND,
  GRIP,
  leg,
  legs,
  PEACE,
  POINTING,
  pose,
  THUMB_UP,
} from './pose-builder'
import type { PosePreset } from './scene-preset'

export const STANDING_POSES: readonly PosePreset[] = [
  pose(['stand', 'Stand'], {}),
  pose(['relaxed', 'Relaxed'], {
    limbs: {
      ...leg('r', [
        [0.14, -1, 0.22],
        [0.02, -1, -0.12],
      ]),
      ...arm('r', [
        [0.3, -1, -0.05],
        [0.1, -1, 0.35],
      ]),
    },
    turns: { pelvis: [0, 0, -5], ...back([0, 0, 8], [0, -10, -4]) },
  }),
  pose(['hands-on-hips', 'Hands on hips'], {
    limbs: {
      ...arms([0.75, -0.75, -0.3], [-0.75, -0.5, 0.45], [-0.7, -0.5, 0.2]),
      ...legs([0.16, -1, 0.03], [0.12, -1, -0.03]),
    },
  }),
  pose(['arms-crossed', 'Arms crossed'], {
    limbs: {
      ...arm('l', [
        [0.3, -1, 0.35],
        [-0.92, 0.18, 0.42],
        [-0.95, 0.2, 0.05],
      ]),
      ...arm('r', [
        [0.3, -1, 0.3],
        [-0.95, 0.08, 0.28],
        [-0.95, 0.25, 0.1],
      ]),
    },
  }),
  pose(['wave', 'Wave'], {
    limbs: arm('r', [
      [1, 0.05, 0.15],
      [0.25, 1, 0.15],
    ]),
    twists: { lowerarm_r: 60 },
    right: FLAT_HAND,
  }),
  pose(['point', 'Point'], {
    limbs: arm('r', [
      [0.15, -0.05, 1],
      [0.05, 0.02, 1],
    ]),
    right: POINTING,
  }),
  pose(['thumbs-up', 'Thumbs up'], {
    limbs: arm('r', [
      [0.3, -0.85, 0.4],
      [0.05, 0.25, 1],
    ]),
    right: THUMB_UP,
  }),
  pose(['peace', 'Peace sign'], {
    limbs: arm('r', [
      [0.5, -0.8, 0.35],
      [0.1, 1, 0.35],
    ]),
    twists: { lowerarm_r: 70 },
    turns: back([0, 0, 0], [0, 0, 10]),
    right: PEACE,
  }),
  pose(['thinking', 'Thinking'], {
    limbs: {
      ...arm('r', [
        [0.05, -0.85, 0.5],
        [-0.42, 1, 0.3],
        [-0.2, 0.9, 0.05],
      ]),
      ...arm('l', [
        [0.25, -1, 0.3],
        [-0.95, 0.05, 0.38],
      ]),
    },
    turns: back([4, 0, 0], [6, 0, 8]),
    right: GRIP,
  }),
  pose(['phone', 'On the phone'], {
    limbs: arm('r', [
      [0.6, -0.85, 0.3],
      [-0.38, 1, 0.12],
      [-0.1, 1, 0],
    ]),
    turns: back([0, 0, 0], [4, 0, 8]),
    right: GRIP,
  }),
  pose(['shrug', 'Shrug'], {
    limbs: arms([0.4, -1, 0.05], [0.75, 0.25, 0.65], [0.9, 0.1, 0.4]),
    twists: { lowerarm_l: 60, lowerarm_r: -60 },
    turns: { clavicle_l: [0, 0, 14], clavicle_r: [0, 0, -14], head: [0, 0, 10] },
    left: FLAT_HAND,
    right: FLAT_HAND,
  }),
  pose(['cheer', 'Cheer'], {
    limbs: arms([0.55, 0.85, 0.05], [0.25, 1, 0.05]),
    turns: back([-6, 0, 0], [-12, 0, 0]),
    left: FIST,
    right: FIST,
  }),
  pose(['bow', 'Bow'], {
    limbs: arms([0.1, -1, 0.15], [0.02, -1, 0.1]),
    turns: { pelvis: [28, 0, 0], ...back([24, 0, 0], [16, 0, 0]) },
  }),
  pose(['open-arms', 'Open arms'], {
    limbs: arms([0.9, -0.25, 0.4], [0.6, 0.12, 0.8]),
    left: FLAT_HAND,
    right: FLAT_HAND,
  }),
  pose(['pray', 'Hands together'], {
    limbs: arms([0.35, -0.95, 0.35], [-0.62, 0.55, 0.6], [-0.08, 1, 0.12]),
    left: FLAT_HAND,
    right: FLAT_HAND,
    turns: back([0, 0, 0], [14, 0, 0]),
  }),
  pose(['a-pose', 'A-pose'], { limbs: arms([0.75, -0.75, 0], [0.75, -0.75, 0.05]) }),
  pose(['t-pose', 'T-pose'], {
    limbs: arms([1, 0, 0], [1, 0, 0.02]),
    left: FLAT_HAND,
    right: FLAT_HAND,
  }),
]
