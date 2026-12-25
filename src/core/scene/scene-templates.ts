import type { CameraFraming, Vec3 } from './camera-moves'
import type { CharacterBody } from './character-body'
import { EXPRESSION_PRESETS } from './expression-presets'
import { MANNEQUIN_ID } from './library'
import { posePreset } from './pose-presets'
import { type ObjectColor, type ObjectKey, originTransform, type SceneObject } from './scene-object'

/** A starting set of objects with a matching view. */
export interface SceneTemplate {
  id: string
  title: string
  framing: CameraFraming
  objects: SceneObject[]
}

interface PlaceOptions {
  turn?: number
  size?: number
  color?: ObjectColor

  /** Where it ends up. The object then moves for the whole clip. */
  to?: Vec3

  /** People only: pose and expression by name. */
  pose?: string
  face?: string
}

type Place = [itemId: string, position: Vec3, options?: PlaceOptions]

function placed([itemId, position, options = {}]: Place, index: number): SceneObject {
  const { turn = 0, size = 1, color = 'grey', to, pose = 'stand', face = 'smile' } = options
  const start = { ...originTransform(position), scale: [size, size, size] as Vec3 }
  const keys: ObjectKey[] = [{ at: 0, ...start, turnDeg: [0, turn, 0] }]

  if (to) {
    keys.push({ at: 1, ...start, turnDeg: [0, turn, 0], position: to })
  }

  let body: CharacterBody | undefined

  if (itemId === MANNEQUIN_ID) {
    body = bodyIn(pose, face)
  }

  return {
    id: `${itemId}-${String(index)}`,
    itemId,
    color,
    keys,
    isSmooth: false,
    isCurved: true,
    isFacingPath: true,
    loop: 'none',
    body,
  }
}

/** A person in a named pose with a named expression. */
function bodyIn(poseId: string, expressionId: string): CharacterBody {
  const expression = EXPRESSION_PRESETS.find((preset) => {
    return preset.id === expressionId
  })

  return {
    poseKeys: [{ at: 0, pose: posePreset(poseId).pose }],
    faceKeys: [{ at: 0, weights: expression?.weights ?? {} }],
    faceLoop: 'none',
    isBlinking: true,
    isBridged: true,
  }
}

/** A new mannequin starts standing and smiling. */
export function characterParts(itemId: string): Pick<SceneObject, 'body'> {
  if (itemId !== MANNEQUIN_ID) {
    return {}
  }

  return { body: bodyIn('stand', 'smile') }
}

export const SCENE_TEMPLATES: readonly SceneTemplate[] = [
  {
    id: 'studio',
    title: 'Studio',
    framing: { target: [0, 1.25, 0], distance: 2.6, azimuthDeg: 12, elevationDeg: 3, fovDeg: 34 },
    objects: (
      [
        ['mannequin', [0, 0, 0]],
        ['box', [-1.6, 0, -2], { size: 0.9 }],
        ['cylinder', [1.8, 0, -1.8], { size: 0.8 }],
        ['cone', [2.8, 0, -4], { size: 1.8 }],
      ] satisfies Place[]
    ).map(placed),
  },
  {
    id: 'street',
    title: 'Street',
    framing: { target: [0, 1.4, 0], distance: 11, azimuthDeg: -8, elevationDeg: 8, fovDeg: 42 },
    objects: (
      [
        ['road', [-4.5, 0, 0]],
        ['mannequin', [0.4, 0, -3], { to: [0.4, 0, 2.5] }],
        ['car', [-3, 0, -16], { color: 'red', to: [-3, 0, 14] }],
        ['tower', [-17, 0, -8]],
        ['house', [-13, 0, 9], { turn: 90 }],
        ['shop', [7, 0, -4], { turn: -90 }],
        ['shop', [7, 0, 5], { turn: -90, color: 'dark' }],
        ['street-lamp', [-0.6, 0, -7], { turn: -90 }],
        ['street-lamp', [-0.6, 0, -17], { turn: -90 }],
        ['tree', [2.2, 0, -8], { color: 'green' }],
        ['person', [1.8, 0, 7], { turn: 180, to: [1.8, 0, 1] }],
        ['bus', [-6.2, 0, 26], { turn: 180, color: 'blue', to: [-6.2, 0, -14] }],
      ] satisfies Place[]
    ).map(placed),
  },
  {
    id: 'forest',
    title: 'Forest',
    framing: { target: [0, 0.8, 0], distance: 8, azimuthDeg: 25, elevationDeg: 8, fovDeg: 40 },
    objects: (
      [
        ['mannequin', [0, 0, -1.5], { to: [0, 0, 2.5] }],
        ['dog', [1.1, 0, -1.8], { color: 'orange', to: [1, 0, 3] }],
        ['pine', [-3, 0, -4], { color: 'green' }],
        ['pine', [3.4, 0, -5], { color: 'green', size: 1.2 }],
        ['pine', [-5.5, 0, -1], { color: 'green', size: 1.3 }],
        ['pine', [5.4, 0, -1.2], { color: 'green' }],
        ['tree', [0.6, 0, -8], { color: 'green', size: 1.2 }],
        ['tree', [-7, 0, -8], { color: 'green', size: 1.4 }],
        ['rock', [-1.9, 0, 0.6]],
        ['bush', [2.6, 0, -1.6], { color: 'green' }],
        ['mountain', [-6, -1, -60], { size: 1.4 }],
        ['bird', [-3, 3, -5], { to: [4, 4, 0] }],
      ] satisfies Place[]
    ).map(placed),
  },
  {
    id: 'room',
    title: 'Living room',
    framing: { target: [0, 1, -0.6], distance: 5, azimuthDeg: 15, elevationDeg: 8, fovDeg: 42 },
    objects: (
      [
        ['window-wall', [0, 0, -3]],
        ['wall', [-3, 0, -1], { turn: 90 }],
        ['sofa', [0, 0, -2.2], { color: 'blue' }],
        ['table', [0, 0, -0.6], { size: 0.7 }],
        ['floor-lamp', [1.7, 0, -2.4]],
        ['shelf', [-2.6, 0, -1.4], { turn: 90 }],
        ['mannequin', [0.45, 0.02, -1.95], { pose: 'sit-crossed', face: 'grin' }],
        ['mannequin', [1.5, 0, 0.2], { turn: -70, pose: 'phone', face: 'doubtful' }],
        ['cat', [-1.4, 0, 0.4], { color: 'orange', to: [0.6, 0, 0.7] }],
      ] satisfies Place[]
    ).map(placed),
  },
  {
    id: 'savanna',
    title: 'Savanna',
    framing: { target: [0, 1.8, 0], distance: 16, azimuthDeg: 30, elevationDeg: 6, fovDeg: 38 },
    objects: (
      [
        ['elephant', [-2, 0, -4], { to: [-1, 0, 3] }],
        ['giraffe', [4, 0, -6], { color: 'yellow', to: [3.5, 0, 0] }],
        ['tree', [-8, 0, -8], { color: 'green', size: 1.6 }],
        ['tree', [9, 0, -9], { color: 'green', size: 1.4 }],
        ['rock', [2.4, 0, 3]],
        ['bird', [-5, 6, -4], { to: [6, 7, 2] }],
        ['mountain', [10, -1, -80], { size: 2 }],
      ] satisfies Place[]
    ).map(placed),
  },
]
