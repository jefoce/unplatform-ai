import { pair, part } from './part-builders'
import type { ItemPart, LibraryItem } from './shapes'

/** Evenly spaced copies of a part. */
function repeat(count: number, build: (index: number) => ItemPart): ItemPart[] {
  return Array.from({ length: count }, (_value, index) => {
    return build(index)
  })
}

function palmLeaf(index: number): ItemPart {
  const angle = (index / 7) * Math.PI * 2

  return part(
    ['sphere', [Math.sin(angle) * 0.85, 4.85, Math.cos(angle) * 0.85], [0.42, 0.1, 1.9]],
    {
      turnDeg: [16, (index / 7) * 360, 0],
    },
  )
}

function windowRow(index: number): ItemPart {
  return part(['box', [0, 3.2 + index * 3, 0], [12.1, 1.3, 12.1]], { shade: 0.55 })
}

export const NATURE_ITEMS: LibraryItem[] = [
  {
    id: 'tree',
    title: 'Tree',
    parts: [
      part(['cylinder', [0, 1.1, 0], [0.32, 2.2, 0.32]], { shade: 0.55 }),
      part(['sphere', [0, 3.3, 0], [2.6, 2.6, 2.6]]),
      part(['sphere', [0.8, 2.8, 0.4], [1.7, 1.5, 1.7]], { shade: 0.9 }),
      part(['sphere', [-0.7, 2.9, -0.4], [1.8, 1.6, 1.8]], { shade: 1.05 }),
    ],
  },
  {
    id: 'pine',
    title: 'Pine',
    parts: [
      part(['cylinder', [0, 0.5, 0], [0.3, 1, 0.3]], { shade: 0.55 }),
      part(['cone', [0, 1.9, 0], [2.4, 2.2, 2.4]]),
      part(['cone', [0, 3.1, 0], [1.9, 2, 1.9]]),
      part(['cone', [0, 4.3, 0], [1.3, 1.8, 1.3]]),
    ],
  },
  {
    id: 'palm',
    title: 'Palm',
    parts: [
      part(['cylinder', [0, 2.45, 0], [0.28, 4.9, 0.28]], { shade: 0.6 }),
      ...repeat(7, palmLeaf),
    ],
  },
  {
    id: 'bush',
    title: 'Bush',
    parts: [
      part(['sphere', [0, 0.42, 0], [1.1, 0.9, 1]]),
      part(['sphere', [0.45, 0.32, 0.15], [0.8, 0.66, 0.8]], { shade: 0.9 }),
      part(['sphere', [-0.42, 0.34, -0.1], [0.8, 0.7, 0.8]], { shade: 1.05 }),
    ],
  },
  {
    id: 'cactus',
    title: 'Cactus',
    parts: [
      part(['capsule', [0, 1.1, 0], [0.42, 2.2, 0.42]]),
      ...pair(['capsule', [0.4, 1.05, 0], [0.24, 0.66, 0.24]], { turnDeg: [0, 0, 90] }),
      ...pair(['capsule', [0.62, 1.4, 0], [0.24, 0.9, 0.24]]),
    ],
  },
  {
    id: 'rock',
    title: 'Rock',
    parts: [
      part(['sphere', [0, 0.35, 0], [1.3, 0.8, 1]]),
      part(['box', [0.2, 0.32, 0.1], [0.85, 0.7, 0.7]], { turnDeg: [14, 30, 18], shade: 0.88 }),
      part(['box', [-0.3, 0.25, -0.1], [0.7, 0.55, 0.75]], { turnDeg: [-10, 60, 12], shade: 0.95 }),
    ],
  },
  {
    id: 'mountain',
    title: 'Mountain',
    parts: [
      part(['pyramid', [0, 9, 0], [28, 18, 24]], { turnDeg: [0, 20, 0] }),
      part(['pyramid', [11, 5.5, 3], [18, 11, 16]], { turnDeg: [0, 50, 0], shade: 0.85 }),
      part(['pyramid', [-12, 6, -2], [20, 12, 18]], { turnDeg: [0, 70, 0], shade: 0.92 }),
    ],
  },
  {
    id: 'cloud',
    title: 'Cloud',
    parts: [
      part(['sphere', [0, 0.9, 0], [3, 1.6, 1.8]], { shade: 1.5 }),
      part(['sphere', [1.4, 0.7, 0.1], [2, 1.2, 1.4]], { shade: 1.4 }),
      part(['sphere', [-1.4, 0.7, -0.1], [2.1, 1.2, 1.5]], { shade: 1.4 }),
    ],
  },
]

export const BUILDING_ITEMS: LibraryItem[] = [
  {
    id: 'house',
    title: 'House',
    parts: [
      part(['box', [0, 1.5, 0], [7, 3, 6]]),
      ...pair(['wedge', [1.95, 4, 0], [6.6, 2, 3.9]], { turnDeg: [0, 90, 0], shade: 0.6 }),
      part(['box', [0, 1.05, 3.02], [1, 2.1, 0.08]], { shade: 0.45 }),
      ...pair(['box', [2.2, 1.6, 3.02], [1.3, 1.2, 0.06]], { shade: 0.45 }),
      part(['box', [2, 4.7, -1.5], [0.7, 1.6, 0.7]], { shade: 0.75 }),
    ],
  },
  {
    id: 'tower',
    title: 'Tower block',
    parts: [part(['box', [0, 16, 0], [12, 32, 12]]), ...repeat(10, windowRow)],
  },
  {
    id: 'shop',
    title: 'Shop',
    parts: [
      part(['box', [0, 2, 0], [8, 4, 6]]),
      part(['box', [1, 1.4, 3.02], [5, 2, 0.08]], { shade: 0.4 }),
      part(['box', [-2.8, 1.1, 3.02], [1.1, 2.2, 0.08]], { shade: 0.4 }),
      part(['wedge', [0, 2.85, 3.5], [7.6, 0.5, 1]], { shade: 1.3 }),
      part(['box', [0, 3.6, 3.05], [4, 0.6, 0.12]], { shade: 1.4 }),
    ],
  },
  {
    id: 'doorway',
    title: 'Doorway',
    parts: [
      ...pair(['box', [1.25, 1.35, 0], [1.5, 2.7, 0.15]]),
      part(['box', [0, 2.4, 0], [1, 0.6, 0.15]]),
    ],
  },
  {
    id: 'window-wall',
    title: 'Window wall',
    parts: [
      ...pair(['box', [1.5, 1.35, 0], [1, 2.7, 0.15]]),
      part(['box', [0, 0.45, 0], [2, 0.9, 0.15]]),
      part(['box', [0, 2.45, 0], [2, 0.5, 0.15]]),
      part(['box', [0, 1.55, 0], [0.06, 1.3, 0.06]]),
    ],
  },
  {
    id: 'stairs',
    title: 'Stairs',
    parts: repeat(8, (index) => {
      const height = (index + 1) * 0.18

      return part(['box', [0, height / 2, 1 - index * 0.29], [1.4, height, 0.29]])
    }),
  },
  {
    id: 'fence',
    title: 'Fence',
    parts: [
      ...repeat(9, (index) => {
        return part(['box', [index * 0.375 - 1.5, 0.5, 0], [0.09, 1, 0.04]])
      }),
      part(['box', [0, 0.75, -0.04], [3.1, 0.08, 0.04]], { shade: 0.8 }),
      part(['box', [0, 0.3, -0.04], [3.1, 0.08, 0.04]], { shade: 0.8 }),
    ],
  },
  {
    id: 'bridge',
    title: 'Bridge',
    parts: [
      part(['box', [0, 2, 0], [4, 0.4, 16]]),
      ...pair(['box', [1.9, 2.7, 0], [0.15, 1, 16]], { shade: 0.8 }),
      ...pair(['cylinder', [1.4, 0.9, 4], [0.7, 1.8, 0.7]], { shade: 0.7 }),
      ...pair(['cylinder', [1.4, 0.9, -4], [0.7, 1.8, 0.7]], { shade: 0.7 }),
    ],
  },
  {
    id: 'street-lamp',
    title: 'Street lamp',
    parts: [
      part(['cylinder', [0, 2.2, 0], [0.12, 4.4, 0.12]], { shade: 0.5 }),
      part(['box', [0, 4.4, 0.45], [0.08, 0.08, 1]], { shade: 0.5 }),
      part(['sphere', [0, 4.3, 0.9], [0.34, 0.2, 0.34]], { shade: 1.6 }),
    ],
  },
  {
    id: 'road',
    title: 'Road',
    parts: [
      part(['box', [0, 0.01, 0], [7, 0.02, 40]], { shade: 0.45 }),
      ...repeat(10, (index) => {
        return part(['box', [0, 0.025, index * 4 - 18], [0.15, 0.01, 2]], { shade: 1.6 })
      }),
    ],
  },
]
