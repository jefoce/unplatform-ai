import { pair, part, wheels } from './part-builders'
import type { ItemPart, LibraryItem, PartJoint } from './shapes'

interface TableLegsParams {
  x: number
  z: number
  height: number
  width: number
}

function fourLegs(params: TableLegsParams): ItemPart[] {
  const { x, z, height, width } = params

  return [
    ...pair(['box', [x, height / 2, z], [width, height, width]], { shade: 0.7 }),
    ...pair(['box', [x, height / 2, -z], [width, height, width]], { shade: 0.7 }),
  ]
}

const ROTOR: PartJoint = {
  pivot: [0, 2.75, 0],
  axis: 'y',
  kind: 'spin',
  drive: 'time',
  cycle: 0.7,
}

export const VEHICLE_ITEMS: LibraryItem[] = [
  {
    id: 'car',
    title: 'Car',
    parts: [
      part(['box', [0, 0.62, 0], [1.8, 0.6, 4.3]]),
      part(['box', [0, 1.15, -0.25], [1.55, 0.55, 2.1]], { shade: 0.5 }),
      ...pair(['box', [0.6, 0.68, 2.16], [0.4, 0.16, 0.05]], { shade: 1.6 }),
      ...wheels({ x: 0.82, axles: [1.35, -1.35], radius: 0.34, width: 0.24 }),
    ],
  },
  {
    id: 'truck',
    title: 'Truck',
    parts: [
      part(['box', [0, 1.6, 2.6], [2.3, 2.2, 1.9]]),
      part(['box', [0, 2, 3.56], [2, 0.8, 0.05]], { shade: 0.45 }),
      part(['box', [0, 2.1, -1.1], [2.4, 2.7, 5.2]], { shade: 1.2 }),
      ...wheels({ x: 1, axles: [2.5, -1.6, -2.8], radius: 0.5, width: 0.32 }),
    ],
  },
  {
    id: 'bus',
    title: 'Bus',
    parts: [
      part(['box', [0, 1.7, 0], [2.5, 2.7, 10]]),
      part(['box', [0, 2.1, 0], [2.54, 0.9, 9]], { shade: 0.45 }),
      part(['box', [0, 2, 5.01], [2.2, 1.3, 0.05]], { shade: 0.45 }),
      ...wheels({ x: 1.12, axles: [3.2, -3], radius: 0.48, width: 0.3 }),
    ],
  },
  {
    id: 'motorbike',
    title: 'Motorbike',
    parts: [
      part(['capsule', [0, 0.72, 0], [0.3, 1.25, 0.4]], { turnDeg: [90, 0, 0] }),
      part(['box', [0, 0.95, -0.35], [0.28, 0.1, 0.7]], { shade: 0.5 }),
      part(['capsule', [0, 0.78, 0.62], [0.08, 0.95, 0.08]], { turnDeg: [-25, 0, 0], shade: 0.6 }),
      part(['cylinder', [0, 1.15, 0.45], [0.05, 0.75, 0.05]], { turnDeg: [0, 0, 90], shade: 0.5 }),
      ...wheels({ x: 0.001, axles: [0.78, -0.72], radius: 0.33, width: 0.13 }),
    ],
  },
  {
    id: 'plane',
    title: 'Plane',
    parts: [
      part(['capsule', [0, 2, 0], [2, 16, 2]], { turnDeg: [90, 0, 0] }),
      part(['box', [0, 1.8, 0.4], [16, 0.18, 2.4]], { shade: 0.85 }),
      part(['box', [0, 2.3, -6.8], [5.4, 0.14, 1.3]], { shade: 0.85 }),
      part(['wedge', [0, 3.6, -6.6], [0.16, 2.6, 2]], { shade: 0.85 }),
      ...pair(['capsule', [3.4, 1.3, 0.9], [0.9, 2, 0.9]], { turnDeg: [90, 0, 0], shade: 0.6 }),
    ],
  },
  {
    id: 'helicopter',
    title: 'Helicopter',
    parts: [
      part(['sphere', [0, 1.6, 0.4], [1.8, 1.9, 3]]),
      part(['capsule', [0, 1.8, -2.6], [0.4, 4, 0.4]], { turnDeg: [90, 0, 0] }),
      part(['wedge', [0, 2.3, -4.4], [0.1, 1, 0.8]], { shade: 0.8 }),
      part(['cylinder', [0, 2.6, 0], [0.16, 0.4, 0.16]], { shade: 0.5 }),
      part(['box', [0, 2.78, 0], [7.5, 0.04, 0.28]], { shade: 0.5, joint: ROTOR }),
      ...pair(['capsule', [0.8, 0.2, 0.3], [0.1, 2.8, 0.1]], { turnDeg: [90, 0, 0], shade: 0.5 }),
      ...pair(['cylinder', [0.7, 0.55, 0.3], [0.08, 0.75, 0.08]], { shade: 0.5 }),
    ],
  },
  {
    id: 'boat',
    title: 'Boat',
    parts: [
      part(['box', [0, 0.45, -0.5], [1.9, 0.9, 4]]),
      part(['pyramid', [0, 0.45, 2.3], [1.34, 1.6, 0.64]], { turnDeg: [90, 0, 0] }),
      part(['box', [0, 1.3, -0.8], [1.3, 0.9, 1.5]], { shade: 1.3 }),
      part(['box', [0, 1.45, -0.04], [1.1, 0.4, 0.04]], { shade: 0.45 }),
    ],
  },
  {
    id: 'rocket',
    title: 'Rocket',
    parts: [
      part(['cylinder', [0, 4.6, 0], [1.6, 7, 1.6]]),
      part(['cone', [0, 9.1, 0], [1.6, 2, 1.6]], { shade: 0.7 }),
      ...pair(['wedge', [1.15, 1.6, 0], [0.12, 2, 0.9]], { turnDeg: [0, -90, 0], shade: 0.7 }),
      part(['cone', [0, 0.7, 0], [1.3, 1.3, 1.3]], { shade: 0.45 }),
    ],
  },
]

export const FURNITURE_ITEMS: LibraryItem[] = [
  {
    id: 'chair',
    title: 'Chair',
    parts: [
      part(['box', [0, 0.45, 0], [0.45, 0.05, 0.45]]),
      part(['box', [0, 0.72, -0.2], [0.45, 0.5, 0.04]]),
      ...fourLegs({ x: 0.2, z: 0.2, height: 0.43, width: 0.04 }),
    ],
  },
  {
    id: 'table',
    title: 'Table',
    parts: [
      part(['box', [0, 0.73, 0], [1.5, 0.05, 0.85]]),
      ...fourLegs({ x: 0.68, z: 0.36, height: 0.71, width: 0.06 }),
    ],
  },
  {
    id: 'sofa',
    title: 'Sofa',
    parts: [
      part(['box', [0, 0.24, 0], [2, 0.36, 0.9]]),
      part(['box', [0, 0.6, -0.36], [2, 0.5, 0.2]]),
      ...pair(['box', [0.94, 0.42, 0], [0.18, 0.5, 0.9]], { shade: 0.85 }),
      ...pair(['box', [0.42, 0.48, 0.06], [0.82, 0.14, 0.72]], { shade: 1.15 }),
    ],
  },
  {
    id: 'bed',
    title: 'Bed',
    parts: [
      part(['box', [0, 0.2, 0], [1.6, 0.3, 2.05]], { shade: 0.6 }),
      part(['box', [0, 0.44, 0], [1.55, 0.2, 2]], { shade: 1.3 }),
      part(['box', [0, 0.65, -1.02], [1.6, 0.9, 0.08]], { shade: 0.6 }),
      ...pair(['box', [0.38, 0.59, -0.75], [0.6, 0.12, 0.38]], { shade: 1.6 }),
    ],
  },
  {
    id: 'desk',
    title: 'Desk with screen',
    parts: [
      part(['box', [0, 0.73, 0], [1.4, 0.04, 0.7]]),
      ...pair(['box', [0.66, 0.36, 0], [0.05, 0.71, 0.65]], { shade: 0.75 }),
      part(['box', [0, 1.05, -0.15], [0.62, 0.37, 0.03]], { shade: 0.4 }),
      part(['box', [0, 0.82, -0.17], [0.06, 0.16, 0.03]], { shade: 0.4 }),
      part(['box', [0, 0.76, 0.15], [0.42, 0.02, 0.13]], { shade: 0.5 }),
    ],
  },
  {
    id: 'shelf',
    title: 'Shelf',
    parts: [
      ...pair(['box', [0.48, 0.95, 0], [0.04, 1.9, 0.32]]),
      ...[0.05, 0.5, 0.95, 1.4, 1.86].map((y) => {
        return part(['box', [0, y, 0], [0.94, 0.04, 0.32]])
      }),
    ],
  },
  {
    id: 'floor-lamp',
    title: 'Floor lamp',
    parts: [
      part(['cylinder', [0, 0.02, 0], [0.32, 0.04, 0.32]], { shade: 0.5 }),
      part(['cylinder', [0, 0.75, 0], [0.03, 1.5, 0.03]], { shade: 0.5 }),
      part(['cone', [0, 1.55, 0], [0.42, 0.36, 0.42]], { shade: 1.5 }),
    ],
  },
]

export const PROP_ITEMS: LibraryItem[] = [
  {
    id: 'crate',
    title: 'Crate',
    parts: [
      part(['box', [0, 0.4, 0], [0.76, 0.76, 0.76]]),
      ...pair(['box', [0.37, 0.4, 0.37], [0.07, 0.8, 0.07]], { shade: 0.7 }),
      ...pair(['box', [0.37, 0.4, -0.37], [0.07, 0.8, 0.07]], { shade: 0.7 }),
    ],
  },
  { id: 'ball', title: 'Ball', parts: [part(['sphere', [0, 0.12, 0], [0.24, 0.24, 0.24]])] },
  {
    id: 'bottle',
    title: 'Bottle',
    parts: [
      part(['cylinder', [0, 0.1, 0], [0.075, 0.2, 0.075]]),
      part(['cone', [0, 0.225, 0], [0.075, 0.06, 0.075]]),
      part(['cylinder', [0, 0.27, 0], [0.028, 0.08, 0.028]], { shade: 0.6 }),
    ],
  },
  {
    id: 'phone',
    title: 'Phone',
    parts: [
      part(['box', [0, 0.08, 0], [0.075, 0.16, 0.01]], { shade: 0.6 }),
      part(['box', [0, 0.08, 0.006], [0.068, 0.148, 0.002]], { shade: 1.5 }),
    ],
  },
  {
    id: 'sign',
    title: 'Sign',
    parts: [
      part(['cylinder', [0, 1.1, 0], [0.06, 2.2, 0.06]], { shade: 0.5 }),
      part(['box', [0, 2.1, 0.04], [0.9, 0.6, 0.03]], { shade: 1.3 }),
    ],
  },
  {
    id: 'umbrella',
    title: 'Umbrella',
    parts: [
      part(['cylinder', [0, 0.45, 0], [0.02, 0.9, 0.02]], { shade: 0.5 }),
      part(['cone', [0, 0.92, 0], [1.05, 0.28, 1.05]]),
    ],
  },
  {
    id: 'campfire',
    title: 'Campfire',
    parts: [
      ...pair(['cylinder', [0.12, 0.1, 0], [0.1, 0.75, 0.1]], {
        turnDeg: [0, 0, 70],
        shade: 0.45,
      }),
      part(['cylinder', [0, 0.1, 0], [0.1, 0.75, 0.1]], { turnDeg: [80, 0, 0], shade: 0.45 }),
      part(['cone', [0, 0.45, 0], [0.4, 0.7, 0.4]], { shade: 1.6 }),
    ],
  },
]
