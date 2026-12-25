import { clamp, isEmpty, isNil, mapValues, omitBy } from 'lodash-es'
import { z } from 'zod'

import { BUILD_GROWTH, type BuildPlace } from './build-growth'
import { BUILD_PARTS, type BuildPart } from './build-parts'

/** `whole` adds to every part, so thin legs stay thinner on a heavy person. */
export const BUILD_AREAS = ['whole', ...BUILD_PARTS] as const

export type BuildArea = (typeof BUILD_AREAS)[number]

const AmountSchema = z.number().min(-1).max(1)

/** From -1 to 1, and 0 is the average person. */
const PartBuildSchema = z.object({ fat: AmountSchema, muscle: AmountSchema })

export type PartBuild = z.infer<typeof PartBuildSchema>

export const BodyBuildSchema = z.partialRecord(z.enum(BUILD_AREAS), PartBuildSchema)

export type BodyBuild = z.infer<typeof BodyBuildSchema>

const AVERAGE: PartBuild = { fat: 0, muscle: 0 }

export function buildOf(build: BodyBuild | undefined, area: BuildArea): PartBuild {
  return build?.[area] ?? AVERAGE
}

/** Average parts are left out, and an average body has no build at all, so scenes keep their hash. */
export function withBuild(
  build: BodyBuild | undefined,
  change: Partial<Record<BuildArea, PartBuild>>,
): BodyBuild | undefined {
  const next = omitBy({ ...build, ...change }, (part) => {
    return isNil(part) || (part.fat === 0 && part.muscle === 0)
  })

  if (isEmpty(next)) {
    return undefined
  }

  return next
}

/** How much of each shape a part gets: more fat, less fat, more muscle, less muscle. */
type ShapeShares = readonly [number, number, number, number]

const NO_SHARES: ShapeShares = [0, 0, 0, 0]

type BuildShares = Record<BuildPart, ShapeShares>

function sharesOf(build: BodyBuild): BuildShares {
  const whole = buildOf(build, 'whole')

  const parts = Object.fromEntries(
    BUILD_PARTS.map((part) => {
      return [part, buildOf(build, part)]
    }),
  ) as Record<BuildPart, PartBuild>

  return mapValues(parts, (own): ShapeShares => {
    const fat = clamp(own.fat + whole.fat, -1, 1)
    const muscle = clamp(own.muscle + whole.muscle, -1, 1)

    return [Math.max(0, fat), Math.max(0, -fat), Math.max(0, muscle), Math.max(0, -muscle)]
  })
}

const known = new WeakMap<BodyBuild, BuildShares>()

/** Read for every frame, so one build is worked out once. */
export function buildShares(build: BodyBuild): BuildShares {
  const shares = known.get(build) ?? sharesOf(build)

  known.set(build, shares)

  return shares
}

/** How much thicker the body is at a place, in meters. */
export function grownBy(build: BodyBuild | undefined, place: BuildPlace): number {
  if (isNil(build)) {
    return 0
  }

  const shares = buildShares(build)
  let grown = 0

  for (const [part, shapes] of BUILD_GROWTH[place]) {
    const own = shares[part] ?? NO_SHARES

    grown += shapes[0] * own[0] + shapes[1] * own[1] + shapes[2] * own[2] + shapes[3] * own[3]
  }

  return grown
}

export const BUILD_LABELS: Record<BuildArea, string> = {
  whole: 'Whole',
  shoulders: 'Shoulders',
  arms: 'Arms',
  hands: 'Hands',
  chest: 'Chest',
  belly: 'Belly',
  hips: 'Hips',
  legs: 'Legs',
  neck: 'Neck',
  face: 'Face',
}

interface BuildPreset {
  id: string
  title: string
  build: BodyBuild | undefined
}

/** Starting points. Every part can be changed after it. */
export const BUILD_PRESETS: readonly BuildPreset[] = [
  { id: 'average', title: 'Average', build: undefined },
  { id: 'slim', title: 'Slim', build: { whole: { fat: -0.8, muscle: -0.1 } } },
  { id: 'athletic', title: 'Athletic', build: { whole: { fat: -0.25, muscle: 0.55 } } },
  {
    id: 'strong',
    title: 'Strong',
    build: { whole: { fat: 0.05, muscle: 1 }, hands: { fat: 0.3, muscle: 0 } },
  },
  {
    id: 'curvy',
    title: 'Curvy',
    build: {
      whole: { fat: 0.25, muscle: 0 },
      belly: { fat: -0.25, muscle: 0 },
      hips: { fat: 0.6, muscle: 0.2 },
      legs: { fat: 0.25, muscle: 0 },
    },
  },
  { id: 'heavy', title: 'Heavy', build: { whole: { fat: 0.95, muscle: 0.1 } } },
]
