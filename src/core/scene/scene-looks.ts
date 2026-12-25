/** What people are made of. Clay is what video models follow best, lines show how it bends. */
export const PEOPLE_LOOKS = ['clay', 'lines', 'skin'] as const

export type PeopleLook = (typeof PEOPLE_LOOKS)[number]

export const LOOK_TITLES = {
  clay: 'Clay',
  lines: 'Clay and lines',
  skin: 'Skin',
} satisfies Record<PeopleLook, string>

export const LIGHT_IDS = [
  'day',
  'soft',
  'side',
  'blue',
  'neon',
  'teal',
  'red',
  'night',
  'silhouette',
] as const

export type LightId = (typeof LIGHT_IDS)[number]

/** One far light. Angles are seen from the camera: 0 is behind it, 90 its right, 180 opposite. */
export interface LightBeam {
  color: number
  intensity: number
  azimuthDeg: number
  elevationDeg: number
}

export interface LightPreset {
  title: string

  /** Color behind everything. The floor takes a darker mix of it. */
  background: number
  floor: number
  ambient: number
  ambientIntensity: number

  /** The first beam casts the shadows. */
  beams: LightBeam[]
}

type BeamRow = [color: number, intensity: number, azimuthDeg: number, elevationDeg: number]

function beam([color, intensity, azimuthDeg, elevationDeg]: BeamRow): LightBeam {
  return { color, intensity, azimuthDeg, elevationDeg }
}

/** Video models copy the color and the side of the light, so each preset has a clear idea. */
export const LIGHT_PRESETS: Record<LightId, LightPreset> = {
  day: {
    title: 'Neutral',
    background: 0x9a9a9a,
    floor: 0x9a9a9a,
    ambient: 0xffffff,
    ambientIntensity: 1.15,
    beams: [beam([0xffffff, 2.6, 38, 42]), beam([0xffffff, 0.7, -140, 25])],
  },
  soft: {
    title: 'Soft studio',
    background: 0x55585f,
    floor: 0x55585f,
    ambient: 0xffffff,
    ambientIntensity: 1.25,
    beams: [
      beam([0xffffff, 1.9, 28, 34]),
      beam([0xdfe8ff, 0.8, -50, 15]),
      beam([0xffffff, 1.4, 165, 35]),
    ],
  },
  side: {
    title: 'Side light',
    background: 0x17181b,
    floor: 0x1d1e21,
    ambient: 0xaab4c8,
    ambientIntensity: 0.28,
    beams: [beam([0xfff1df, 4.2, 78, 24]), beam([0xbfd0ff, 0.9, -150, 30])],
  },
  blue: {
    title: 'Blue stage',
    background: 0x1c2f9e,
    floor: 0x0c1440,
    ambient: 0x8fa2ff,
    ambientIntensity: 0.55,
    beams: [beam([0xffffff, 3.2, 30, 32]), beam([0x4f6bff, 3.2, 155, 25])],
  },
  neon: {
    title: 'Pink and cyan',
    background: 0x1a1440,
    floor: 0x100c26,
    ambient: 0x7a6cff,
    ambientIntensity: 0.6,
    beams: [
      beam([0xff4fc4, 4.8, 68, 22]),
      beam([0x35d8ff, 4.2, -68, 18]),
      beam([0xff5ad0, 2.4, 170, 35]),
    ],
  },
  teal: {
    title: 'Teal and orange',
    background: 0x0f4a44,
    floor: 0x0b2623,
    ambient: 0x9fd8cf,
    ambientIntensity: 0.4,
    beams: [beam([0xffb066, 4, 58, 26]), beam([0x1fe0b8, 3.6, -135, 22])],
  },
  red: {
    title: 'Red stage',
    background: 0xa8201c,
    floor: 0x3a0b0a,
    ambient: 0xff9a8c,
    ambientIntensity: 0.4,
    beams: [beam([0xfff0ea, 3, 24, 30]), beam([0xff3a2c, 3.6, 150, 24])],
  },
  night: {
    title: 'Moonlight',
    background: 0x070a14,
    floor: 0x0d1120,
    ambient: 0x6f86c8,
    ambientIntensity: 0.4,
    beams: [beam([0x9db8ff, 3.2, -62, 48]), beam([0xffb46a, 0.8, 95, 8])],
  },
  silhouette: {
    title: 'Silhouette',
    background: 0x2a49d8,
    floor: 0x0a1030,
    ambient: 0x3040a0,
    ambientIntensity: 0.12,
    beams: [beam([0x5f7cff, 3.2, 160, 28]), beam([0x5f7cff, 3.2, -160, 28])],
  },
}
