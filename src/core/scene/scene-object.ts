import { clamp } from 'lodash-es'
import { z } from 'zod'

import { type Vec3, Vec3Schema } from './camera-moves'
import { CharacterBodySchema } from './character-body'

/** Clay colors. Different colors let a prompt point at one object. */
export const OBJECT_COLORS = {
  grey: '#a8a8a8',
  white: '#e6e6e6',
  dark: '#4a4a4a',
  red: '#c4524a',
  orange: '#cf8a45',
  yellow: '#cdb74e',
  green: '#6d9a5c',
  blue: '#5a82b8',
} as const

export type ObjectColor = keyof typeof OBJECT_COLORS

const COLOR_IDS = Object.keys(OBJECT_COLORS) as [ObjectColor, ...ObjectColor[]]

export const MAX_OBJECT_KEYS = 50
export const MAX_OBJECT_NAME = 40
const MAX_COORD = 500
const MIN_SCALE = 0.01
const MAX_SCALE = 100

const PlaceSchema = Vec3Schema.refine((at) => {
  return at.every((value) => {
    return Math.abs(value) <= MAX_COORD
  })
}, 'Too far away')

const ScaleSchema = Vec3Schema.refine((scale) => {
  return scale.every((value) => {
    return value >= MIN_SCALE && value <= MAX_SCALE
  })
}, 'Size is out of range')

/** How an object gets to a key through the air. Without it the object moves along the ground. */
const FLIGHTS = ['jump', 'throw', 'drop'] as const

export type FlightKind = (typeof FLIGHTS)[number]

/** Place, turn and size at one moment of the clip. `at` runs from 0 to 1. */
const ObjectKeySchema = z.object({
  at: z.number().min(0).max(1),
  position: PlaceSchema,
  turnDeg: Vec3Schema,
  scale: ScaleSchema,
  way: z.enum(FLIGHTS).optional(),
})

export type ObjectKey = z.infer<typeof ObjectKeySchema>

export type ObjectTransform = Omit<ObjectKey, 'at' | 'way'>

/** Repeating motion added on top of the keys. */
export const OBJECT_LOOPS = ['none', 'spin', 'bob', 'sway'] as const

export type ObjectLoop = (typeof OBJECT_LOOPS)[number]

/** One thing in the scene. A single key means it stands still. */
export const SceneObjectSchema = z.object({
  id: z.string().min(1).max(80),
  itemId: z.string().min(1).max(80),
  color: z.enum(COLOR_IDS),

  /** Given by the user. Without it the object is called after its library item. */
  name: z.string().max(MAX_OBJECT_NAME).optional(),

  /** Kept in the scene but not drawn. */
  isHidden: z.boolean().optional(),
  keys: z.array(ObjectKeySchema).min(1).max(MAX_OBJECT_KEYS),
  isSmooth: z.boolean(),

  /** Goes through its keys on one curve instead of straight lines. */
  isCurved: z.boolean().optional(),
  isFacingPath: z.boolean(),
  loop: z.enum(OBJECT_LOOPS),

  /** Mannequins only. */
  body: CharacterBodySchema.optional(),
})

export type SceneObject = z.infer<typeof SceneObjectSchema>

export const MAX_SCENE_OBJECTS = 200

export function originTransform(position: Vec3): ObjectTransform {
  return { position, turnDeg: [0, 0, 0], scale: [1, 1, 1] }
}

function clampVec(vec: Vec3, range: readonly [number, number]): Vec3 {
  return [clamp(vec[0], ...range), clamp(vec[1], ...range), clamp(vec[2], ...range)]
}

/** Keeps an object inside the limits of the file format, so the scene can always be saved. */
export function limitTransform(transform: ObjectTransform): ObjectTransform {
  return {
    position: clampVec(transform.position, [-MAX_COORD, MAX_COORD]),
    turnDeg: transform.turnDeg,
    scale: clampVec(transform.scale, [MIN_SCALE, MAX_SCALE]),
  }
}
