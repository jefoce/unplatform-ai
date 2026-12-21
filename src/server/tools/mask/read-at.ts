import 'server-only'

export function byteAt(data: Uint8Array, index: number): number {
  return data[index] ?? 0
}

export function intAt(data: Int32Array, index: number): number {
  return data[index] ?? 0
}

export function floatAt(data: Float32Array, index: number): number {
  return data[index] ?? 0
}

export function uint16At(data: Uint16Array, index: number): number {
  return data[index] ?? 0
}

export function distanceAt(data: Float64Array, index: number): number {
  return data[index] ?? Number.POSITIVE_INFINITY
}
