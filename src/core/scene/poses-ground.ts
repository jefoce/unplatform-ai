import { arm, arms, back, FLAT_HAND, leg, legs, pose, TOES_BACK, TOES_UP } from './pose-builder'
import type { PosePreset } from './scene-preset'

export const GROUND_POSES: readonly PosePreset[] = [
  pose(['lie-back', 'On the back'], {
    limbs: {
      ...legs([0.12, 0, 1], [0.08, -0.02, 1], TOES_UP),
      ...arms([0.45, -0.04, 1], [0.2, -0.02, 1]),
    },
    turns: { pelvis: [-90, 0, 0] },
  }),
  pose(['sunbathe', 'Hands behind head'], {
    limbs: {
      ...leg('l', [
        [0.08, 0.75, 0.68],
        [0.03, -0.9, 0.5],
      ]),
      ...leg('r', [[0.1, 0.02, 1], [0.06, -0.02, 1], TOES_UP]),
      ...arms([0.75, 0.08, -0.65], [-0.75, 0.05, -0.55]),
    },
    turns: { pelvis: [-90, 0, 0], neck_01: [14, 0, 0], head: [10, 0, 0] },
  }),
  pose(['lie-front', 'Face down'], {
    limbs: {
      ...legs([0.12, 0, -1], [0.08, 0.02, -1], TOES_BACK),
      ...arms([0.9, -0.05, 0.45], [0.05, -0.02, 1]),
    },
    turns: { pelvis: [90, 0, 0], neck_01: [0, 35, 0], head: [0, 40, 0] },
  }),
  pose(['sleep', 'Sleep on side'], {
    limbs: {
      thigh_l: [0.72, -0.02, 0.7],
      calf_l: [0.8, -0.04, -0.6],
      foot_l: [0.9, 0, -0.1],
      thigh_r: [0.85, 0, 0.52],
      calf_r: [0.8, 0, -0.6],
      foot_r: [0.9, 0, -0.1],
      upperarm_l: [0.1, -0.3, 0.95],
      lowerarm_l: [-0.65, -0.1, 0.75],
      hand_l: [-0.8, 0, 0.6],
      upperarm_r: [0.1, -0.02, 1],
      lowerarm_r: [-0.95, 0, -0.2],
      hand_r: [-1, 0, -0.2],
    },
    turns: { pelvis: [0, 0, 90], ...back([14, 0, 0], [16, 0, 0]) },
  }),
  pose(['crawl', 'Crawl'], {
    limbs: {
      ...arm('l', [
        [0.08, -0.92, 0.38],
        [0, -0.97, 0.22],
        [0, -0.25, 1],
      ]),
      ...arm('r', [
        [0.08, -1, -0.12],
        [0, -1, 0.05],
        [0, -0.25, 1],
      ]),
      ...leg('l', [[0.08, -0.98, -0.18], [0.03, -0.06, -1], TOES_BACK]),
      ...leg('r', [[0.08, -0.95, 0.3], [0.03, -0.1, -1], TOES_BACK]),
    },
    turns: { pelvis: [86, 0, 0], neck_01: [-24, 0, 0], head: [-24, 0, 0] },
    left: FLAT_HAND,
    right: FLAT_HAND,
  }),
  pose(['plank', 'Push-up'], {
    limbs: {
      ...arms([0.12, -1, 0.08], [0, -1, 0], [0, -0.25, 1]),
      ...legs([0.05, -0.32, -0.95], [0.03, -0.32, -0.95], [0, -1, 0.05]),
    },
    turns: { pelvis: [72, 0, 0], neck_01: [-12, 0, 0], head: [-10, 0, 0] },
    left: FLAT_HAND,
    right: FLAT_HAND,
  }),
  pose(['fallen', 'Fallen'], {
    limbs: {
      ...leg('l', [[0.55, -0.02, -0.8], [0.1, 0, -1], TOES_BACK]),
      ...leg('r', [[0.3, 0, -0.95], [0.45, 0, -0.9], TOES_BACK]),
      ...arm('l', [
        [0.75, 0, 0.7],
        [-0.3, 0, 1],
      ]),
      ...arm('r', [
        [1, 0, -0.15],
        [0.5, 0, -0.85],
      ]),
    },
    turns: { pelvis: [90, 0, 0], ...back([0, 0, 14], [0, -75, 0]) },
  }),
]
