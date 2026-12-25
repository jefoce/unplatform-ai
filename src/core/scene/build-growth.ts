import type { BuildPart } from './build-parts'

/** Meters at full strength: more fat, less fat, more muscle, less muscle. */
type Growth = readonly [part: BuildPart, shapes: readonly [number, number, number, number]]

/**
 * How much thicker the body gets at each place. Measured on the mesh.
 * Written by scripts/scene/build-body-shapes.py.
 */
export const BUILD_GROWTH = {
  hipsSide: [
    ['belly', [0.0147, -0.0022, 0.0001, 0.0067]],
    ['hips', [0.031, -0.0102, -0.0019, 0.0116]],
    ['legs', [0.0015, -0.0005, -0.0002, 0.0005]],
  ],
  hipsFront: [['belly', [0.0421, -0.0217, -0.0151, 0.007]]],
  hipsBack: [
    ['belly', [0.003, -0.0006, -0.0022, 0.0035]],
    ['hips', [0.0205, -0.0067, -0.0122, 0.0193]],
  ],
  waistSide: [['belly', [0.0539, -0.0166, -0.002, 0.0154]]],
  waistFront: [['belly', [0.0641, -0.0213, -0.0121, 0.0157]]],
  waistBack: [['belly', [0.0257, -0.0039, 0.0036, 0.0171]]],
  chestSide: [
    ['shoulders', [0.0035, -0.0022, 0.0044, -0.0002]],
    ['chest', [0.0165, -0.0032, 0.0132, 0.0032]],
  ],
  chestFront: [['chest', [0.0075, -0.015, 0.0153, 0.0084]]],
  chestBack: [['chest', [0.0125, 0.0056, 0.0167, 0.0131]]],
  shoulder: [
    ['shoulders', [0.0094, -0.0075, 0.0096, 0.0004]],
    ['chest', [0.002, -0.0007, 0.002, 0.0005]],
  ],
  elbow: [['arms', [0.0111, -0.0039, 0.0026, 0.0004]]],
  forearm: [['arms', [0.0172, -0.0064, 0.0085, -0.003]]],
  wrist: [
    ['arms', [0.0063, -0.0003, -0.0002, 0.0]],
    ['hands', [0.0056, -0.0004, 0.0003, 0.0]],
  ],
  palm: [['hands', [0.0025, -0.0008, 0.001, -0.0001]]],
  fingers: [['hands', [0.0017, -0.0007, 0.0008, -0.0002]]],
  thighTop: [
    ['hips', [0.0154, -0.008, -0.0023, 0.0043]],
    ['legs', [0.0167, -0.0096, -0.0022, 0.0037]],
  ],
  knee: [['legs', [0.0115, -0.0083, 0.0025, -0.0011]]],
  ankle: [['legs', [0.0004, 0.0019, 0.0008, 0.0011]]],
} as const satisfies Record<string, readonly Growth[]>

export type BuildPlace = keyof typeof BUILD_GROWTH
