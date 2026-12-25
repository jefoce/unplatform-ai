import type { CameraFraming, CameraMove } from './camera-moves'
import type { CameraPreset } from './scene-preset'

type Name = [id: string, title: string]

function camera([id, title]: Name, move: Partial<CameraMove>): CameraPreset {
  return {
    type: 'camera',
    id,
    title,
    move: { kind: 'static', amount: 0, ease: 'in-out', shake: 0, ...move },
  }
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  camera(['static', 'Static'], {}),
  camera(['push-in', 'Push in'], { kind: 'dolly', amount: 0.6 }),
  camera(['pull-out', 'Pull out'], { kind: 'dolly', amount: -1.2 }),
  camera(['truck-right', 'Truck right'], { kind: 'truck', amount: 0.8, ease: 'linear' }),
  camera(['truck-left', 'Truck left'], { kind: 'truck', amount: -0.8, ease: 'linear' }),
  camera(['pan', 'Pan'], { kind: 'pan', amount: 30 }),
  camera(['tilt-up', 'Tilt up'], { kind: 'tilt', amount: 20 }),
  camera(['pedestal-up', 'Pedestal up'], { kind: 'pedestal', amount: 0.5 }),
  camera(['crane-up', 'Crane up'], { kind: 'crane', amount: 1.5 }),
  camera(['orbit', 'Orbit'], { kind: 'orbit', amount: 360, ease: 'linear' }),
  camera(['arc', 'Arc'], { kind: 'orbit', amount: 60 }),
  camera(['roll', 'Dutch roll'], { kind: 'roll', amount: 20 }),
  camera(['zoom-in', 'Zoom in'], { kind: 'zoom', amount: 2 }),
  camera(['dolly-zoom', 'Dolly zoom'], { kind: 'dolly-zoom', amount: 0.7 }),
  camera(['whip-pan', 'Whip pan'], { kind: 'pan', amount: 90, ease: 'whip' }),
  camera(['handheld', 'Handheld'], { shake: 0.7, ease: 'linear' }),
]

/** A view of a person at the origin. The camera then moves to where they stand. */
interface FramingPreset {
  id: string
  title: string
  framing: CameraFraming
}

type FramingRow = [name: Name, height: number, distance: number, angles?: Angles]

type Angles = [azimuthDeg: number, elevationDeg: number, fovDeg?: number]

function shot([[id, title], height, distance, angles = [0, 2]]: FramingRow): FramingPreset {
  const [azimuthDeg, elevationDeg, fovDeg = 30] = angles

  return {
    id,
    title,
    framing: { target: [0, height, 0], distance, azimuthDeg, elevationDeg, fovDeg },
  }
}

export const FRAMING_PRESETS: readonly FramingPreset[] = [
  shot([['face', 'Close-up'], 1.55, 0.85]),
  shot([['bust', 'Medium close-up'], 1.45, 1.5]),
  shot([['medium', 'Medium shot'], 1.25, 2.3]),
  shot([['knees', 'Knee shot'], 1.05, 3.2, [10, 3]]),
  shot([['body', 'Full body'], 0.9, 4.2, [20, 5]]),
  shot([['wide', 'Wide shot'], 1.1, 8, [20, 6, 36]]),
  shot([['low', 'Low angle'], 1.15, 2.6, [15, -22, 36]]),
  shot([['high', 'High angle'], 0.95, 3.8, [15, 42, 34]]),
  shot([['side', 'Side view'], 1.2, 2.8, [90, 2]]),
  shot([['three-quarter', 'Three-quarter'], 1.35, 2, [42, 4]]),
  shot([['back', 'From behind'], 1.3, 2.6, [180, 6]]),
  shot([['top', 'From above'], 0.6, 4.6, [0, 80, 36]]),
]
