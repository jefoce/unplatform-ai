import { isEmpty, isNil } from 'lodash-es'

import type { Tone } from './status-tone'

export interface RgbaColor {
  red: number
  green: number
  blue: number
  alpha: number
}

export interface ColorStop {
  offset: number
  color: string
}

export interface AlphaStop {
  offset: number
  alpha: number
}

export type PendingMaskBand = 'ring' | 'halo'

interface GlowStopsParams {
  tone: Tone
  color: string
}

interface MaskStopsParams {
  band: PendingMaskBand
  radius: number
}

interface PendingMaskOffset {
  offset: number
  alpha: number
}

interface PendingMaskBands {
  ring: PendingMaskOffset[]
  halo: PendingMaskOffset[]
}

interface PendingGlowAlpha {
  accent: number
  gray: number
  red: number
}

const GLOW_ALPHA: PendingGlowAlpha = { accent: 0.32, gray: 0.18, red: 0.22 }
const GLOW_FADE_STOP = 0.9
const RING_MASK_FRACTION = 0.6
const RGB_PATTERN = /^rgba?\(([^)]+)\)$/i
const STOP_PATTERN = /^(.*?)\s+(-?\d+(?:\.\d+)?)deg$/

const MASK_BANDS: PendingMaskBands = {
  ring: [
    { offset: -7, alpha: 0 },
    { offset: -4.5, alpha: 0.4 },
    { offset: -2.5, alpha: 0.8 },
    { offset: -0.75, alpha: 1 },
    { offset: 0.75, alpha: 1 },
    { offset: 2.5, alpha: 0.8 },
    { offset: 4.5, alpha: 0.4 },
    { offset: 7, alpha: 0 },
  ],
  halo: [
    { offset: -14, alpha: 0 },
    { offset: -9, alpha: 0.4 },
    { offset: -5, alpha: 0.8 },
    { offset: -0.75, alpha: 1 },
    { offset: 0.75, alpha: 1 },
    { offset: 5, alpha: 0.8 },
    { offset: 9, alpha: 0.4 },
    { offset: 14, alpha: 0 },
  ],
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function parseHex(value: string): RgbaColor | null {
  if (!/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
    return null
  }

  const digits = value.slice(1)

  if (digits.length === 3 || digits.length === 4) {
    const red = Number.parseInt(`${digits.charAt(0)}${digits.charAt(0)}`, 16)
    const green = Number.parseInt(`${digits.charAt(1)}${digits.charAt(1)}`, 16)
    const blue = Number.parseInt(`${digits.charAt(2)}${digits.charAt(2)}`, 16)

    const alpha =
      digits.length === 4 ? Number.parseInt(`${digits.charAt(3)}${digits.charAt(3)}`, 16) / 255 : 1

    return { red, green, blue, alpha }
  }

  const red = Number.parseInt(digits.slice(0, 2), 16)
  const green = Number.parseInt(digits.slice(2, 4), 16)
  const blue = Number.parseInt(digits.slice(4, 6), 16)
  const alpha = digits.length === 8 ? Number.parseInt(digits.slice(6, 8), 16) / 255 : 1

  return { red, green, blue, alpha }
}

function parseAlpha(value: string | undefined): number {
  if (isNil(value)) {
    return 1
  }

  if (value.endsWith('%')) {
    return Number.parseFloat(value.slice(0, -1)) / 100
  }

  return Number.parseFloat(value)
}

function parseRgb(value: string): RgbaColor | null {
  const match = RGB_PATTERN.exec(value)

  if (isNil(match)) {
    return null
  }

  const parts = (match[1] ?? '').trim().split(/[\s,/]+/)
  const redText = parts[0]
  const greenText = parts[1]
  const blueText = parts[2]

  if (isNil(redText) || isNil(greenText) || isNil(blueText)) {
    return null
  }

  const red = Number.parseFloat(redText)
  const green = Number.parseFloat(greenText)
  const blue = Number.parseFloat(blueText)
  const alpha = parseAlpha(parts[3])

  if (![red, green, blue, alpha].every(Number.isFinite)) {
    return null
  }

  return { red, green, blue, alpha }
}

export function parseColor(value: string): RgbaColor | null {
  const trimmed = value.trim()

  if (trimmed.startsWith('#')) {
    return parseHex(trimmed)
  }

  return parseRgb(trimmed)
}

function rgbaString(color: RgbaColor): string {
  const alpha = Number(color.alpha.toFixed(4))

  return `rgba(${String(color.red)}, ${String(color.green)}, ${String(color.blue)}, ${String(alpha)})`
}

export function glowGradientStops(params: GlowStopsParams): ColorStop[] | null {
  const { tone, color } = params
  const parsed = parseColor(color)

  if (isNil(parsed)) {
    return null
  }

  const alpha = parsed.alpha * GLOW_ALPHA[tone]

  return [
    { offset: 0, color: rgbaString({ ...parsed, alpha }) },
    { offset: GLOW_FADE_STOP, color: rgbaString({ ...parsed, alpha: 0 }) },
  ]
}

function splitTopLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''

  for (const char of value) {
    if (char === '(') {
      depth += 1
    }

    if (char === ')') {
      depth -= 1
    }

    if (char === ',' && depth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  parts.push(current.trim())

  return parts.filter((part) => {
    return !isEmpty(part)
  })
}

function parseRingStop(part: string): ColorStop | null {
  const match = STOP_PATTERN.exec(part.trim())

  if (isNil(match)) {
    return null
  }

  const color = (match[1] ?? '').trim()
  const angle = Number(match[2])

  if (isEmpty(color) || !Number.isFinite(angle)) {
    return null
  }

  return { offset: clampUnit(angle / 360), color }
}

export function parseRingStops(value: string): ColorStop[] | null {
  const stops: ColorStop[] = []

  for (const part of splitTopLevel(value)) {
    const stop = parseRingStop(part)

    if (isNil(stop)) {
      return null
    }

    stops.push(stop)
  }

  if (stops.length < 2) {
    return null
  }

  return stops
}

export function maskGradientStops(params: MaskStopsParams): AlphaStop[] {
  const { band, radius } = params

  if (radius <= 0) {
    return []
  }

  const base = radius * RING_MASK_FRACTION

  return MASK_BANDS[band].map((stop) => {
    return { offset: clampUnit((base + stop.offset) / radius), alpha: stop.alpha }
  })
}
