/** Quick picks for the background and for bars. */
export const FILL_COLORS = [
  '#000000',
  '#ffffff',
  '#1c1f24',
  '#e9e4da',
  '#ff5a5f',
  '#ffb703',
  '#2a9d8f',
  '#4361ee',
] as const

export interface Yuv {
  y: number
  u: number
  v: number
}

/** Channels of `#rrggbb` from 0 to 1. */
export function rgbOf(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)

  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/** The same color as BT.709 video samples, so ffmpeg has nothing left to convert. */
export function yuvOf(hex: string): Yuv {
  const [red, green, blue] = rgbOf(hex)
  const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue

  return {
    y: Math.round(16 + 219 * luma),
    u: Math.round(128 + (224 * (blue - luma)) / 1.8556),
    v: Math.round(128 + (224 * (red - luma)) / 1.5748),
  }
}

/** Filter that paints a whole picture in one color. */
export function paintStep(hex: string): string {
  const { y, u, v } = yuvOf(hex)

  return `lutyuv=y=${y}:u=${u}:v=${v}`
}

/** First pick for the lower end of two-colored letters. */
export const SECOND_TEXT_COLOR = '#ff4fa3'

/** Any solid color. Shapes in it are only there for their shadow. */
export const SHAPE_COLOR = '#000000'

/** The three parts of light a color split pulls apart, from left to right. */
export const LIGHT_PARTS = ['#ff0000', '#00ff00', '#0000ff'] as const
