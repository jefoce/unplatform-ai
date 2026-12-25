/** Parts with their own fat and muscle, in the order of the shape file. */
export const BUILD_PARTS = [
  'shoulders',
  'arms',
  'hands',
  'chest',
  'belly',
  'hips',
  'legs',
  'neck',
  'face',
] as const

export type BuildPart = (typeof BUILD_PARTS)[number]
