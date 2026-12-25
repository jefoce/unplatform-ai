import { pair, part, quadruped } from './part-builders'
import type { LibraryItem, PartJoint } from './shapes'

const WING: PartJoint = {
  pivot: [0.05, 0.3, 0],
  axis: 'z',
  kind: 'swing',
  drive: 'time',
  deg: 35,
  cycle: 0.5,
}

const TAIL_FIN: PartJoint = {
  pivot: [0, 0.3, -0.3],
  axis: 'y',
  kind: 'swing',
  drive: 'time',
  deg: 25,
  cycle: 0.8,
}

/** Real sizes in meters, so animals match the mannequin. */
export const ANIMAL_ITEMS: LibraryItem[] = [
  {
    id: 'dog',
    title: 'Dog',
    parts: [
      ...quadruped({
        body: { length: 0.7, height: 0.26, width: 0.24 },
        legHeight: 0.34,
        legWidth: 0.08,
        neck: { length: 0.18, width: 0.14, tiltDeg: 40 },
        head: [0.17, 0.17, 0.24],
        tail: 0.28,
      }),
      part(['capsule', [0, 0.61, 0.6], [0.08, 0.16, 0.08]], { turnDeg: [90, 0, 0], shade: 0.8 }),
      ...pair(['cone', [0.06, 0.74, 0.45], [0.06, 0.11, 0.04]], { shade: 0.7 }),
    ],
  },
  {
    id: 'cat',
    title: 'Cat',
    parts: [
      ...quadruped({
        body: { length: 0.42, height: 0.15, width: 0.14 },
        legHeight: 0.17,
        legWidth: 0.045,
        neck: { length: 0.08, width: 0.09, tiltDeg: 45 },
        head: [0.12, 0.11, 0.12],
        tail: 0.28,
      }),
      ...pair(['cone', [0.035, 0.4, 0.27], [0.045, 0.06, 0.03]], { shade: 0.7 }),
    ],
  },
  {
    id: 'horse',
    title: 'Horse',
    parts: quadruped({
      body: { length: 1.7, height: 0.62, width: 0.55 },
      legHeight: 0.92,
      legWidth: 0.16,
      neck: { length: 0.7, width: 0.28, tiltDeg: 40 },
      head: [0.22, 0.26, 0.62],
      tail: 0.75,
    }),
  },
  {
    id: 'cow',
    title: 'Cow',
    parts: [
      ...quadruped({
        body: { length: 1.8, height: 0.8, width: 0.7 },
        legHeight: 0.62,
        legWidth: 0.18,
        neck: { length: 0.3, width: 0.36, tiltDeg: 60 },
        head: [0.3, 0.32, 0.55],
        tail: 0.7,
      }),
      ...pair(['cone', [0.17, 1.42, 1.15], [0.06, 0.22, 0.06]], {
        turnDeg: [0, 0, -50],
        shade: 1.3,
      }),
    ],
  },
  {
    id: 'elephant',
    title: 'Elephant',
    parts: [
      ...quadruped({
        body: { length: 3.4, height: 1.9, width: 1.6 },
        legHeight: 1.35,
        legWidth: 0.5,
        neck: { length: 0.4, width: 0.9, tiltDeg: 65 },
        head: [1, 1.15, 1.1],
        tail: 1,
      }),
      part(['capsule', [0, 1.6, 2.6], [0.3, 1.9, 0.3]], { turnDeg: [-8, 0, 0] }),
      ...pair(['sphere', [0.72, 2.6, 1.95], [0.95, 1.15, 0.12]], {
        turnDeg: [0, 30, 0],
        shade: 0.85,
      }),
      ...pair(['cone', [0.3, 2.1, 2.75], [0.12, 0.8, 0.12]], {
        turnDeg: [70, 0, 0],
        shade: 1.4,
      }),
    ],
  },
  {
    id: 'giraffe',
    title: 'Giraffe',
    parts: quadruped({
      body: { length: 1.7, height: 0.85, width: 0.65 },
      legHeight: 1.9,
      legWidth: 0.17,
      neck: { length: 2, width: 0.3, tiltDeg: 20 },
      head: [0.24, 0.26, 0.62],
      tail: 0.8,
    }),
  },
  {
    id: 'bear',
    title: 'Bear',
    parts: [
      ...quadruped({
        body: { length: 1.6, height: 0.85, width: 0.75 },
        legHeight: 0.48,
        legWidth: 0.25,
        neck: { length: 0.2, width: 0.45, tiltDeg: 60 },
        head: [0.42, 0.4, 0.55],
        tail: 0.12,
      }),
      ...pair(['sphere', [0.16, 1.3, 1], [0.13, 0.13, 0.07]], { shade: 0.8 }),
    ],
  },
  {
    id: 'rabbit',
    title: 'Rabbit',
    parts: [
      part(['sphere', [0, 0.13, 0], [0.18, 0.22, 0.3]]),
      part(['sphere', [0, 0.27, 0.13], [0.12, 0.12, 0.14]]),
      ...pair(['capsule', [0.03, 0.39, 0.1], [0.035, 0.17, 0.025]]),
      part(['sphere', [0, 0.14, -0.16], [0.07, 0.07, 0.07]], { shade: 1.4 }),
    ],
  },
  {
    id: 'bird',
    title: 'Bird',
    parts: [
      part(['sphere', [0, 0.3, 0], [0.14, 0.14, 0.36]]),
      part(['sphere', [0, 0.36, 0.19], [0.1, 0.1, 0.11]]),
      part(['cone', [0, 0.355, 0.27], [0.035, 0.08, 0.035]], { turnDeg: [90, 0, 0], shade: 0.6 }),
      part(['wedge', [0, 0.31, -0.22], [0.12, 0.03, 0.16]]),
      part(['box', [0.27, 0.32, 0], [0.46, 0.015, 0.17]], { shade: 0.85, joint: WING }),
      part(['box', [-0.27, 0.32, 0], [0.46, 0.015, 0.17]], {
        shade: 0.85,
        joint: { ...WING, pivot: [-0.05, 0.3, 0], phase: 0.5 },
      }),
    ],
  },
  {
    id: 'fish',
    title: 'Fish',
    parts: [
      part(['sphere', [0, 0.3, 0], [0.14, 0.26, 0.66]]),
      part(['wedge', [0, 0.45, 0], [0.02, 0.14, 0.2]], { shade: 0.8 }),
      part(['pyramid', [0, 0.3, -0.4], [0.03, 0.24, 0.3]], {
        turnDeg: [90, 0, 0],
        shade: 0.8,
        joint: TAIL_FIN,
      }),
    ],
  },
]
