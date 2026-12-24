export interface PixelBuffer {
  width: number
  height: number
  channels: 3 | 4
  data: Uint8ClampedArray
}
