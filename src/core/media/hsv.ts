import { isNil } from 'lodash-es'

/** Hue in degrees, saturation and value from 0 to 1. */
export interface Hsv {
  hue: number
  saturation: number
  value: number
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i

/** `#rrggbb` in lower case for what a person typed or pasted, or null when it is no color. */
export function hexOf(text: string): string | null {
  const digits = HEX.exec(text.trim())?.[1]?.toLowerCase()

  if (isNil(digits)) {
    return null
  }

  if (digits.length === 6) {
    return `#${digits}`
  }

  return `#${[...digits]
    .map((digit) => {
      return digit + digit
    })
    .join('')}`
}

export function hsvOf(hex: string): Hsv {
  const number = Number.parseInt(hex.slice(1), 16)
  const red = ((number >> 16) & 255) / 255
  const green = ((number >> 8) & 255) / 255
  const blue = (number & 255) / 255
  const value = Math.max(red, green, blue)
  const range = value - Math.min(red, green, blue)

  if (range === 0) {
    return { hue: 0, saturation: 0, value }
  }

  let turn = (red - green) / range + 4

  if (value === red) {
    turn = ((green - blue) / range + 6) % 6
  } else if (value === green) {
    turn = (blue - red) / range + 2
  }

  return { hue: turn * 60, saturation: range / value, value }
}

export function hexOfHsv(color: Hsv): string {
  const { hue, saturation, value } = color

  const channel = (offset: number): string => {
    const place = (offset + hue / 60) % 6
    const light = value - value * saturation * Math.max(0, Math.min(place, 4 - place, 1))

    return Math.round(light * 255)
      .toString(16)
      .padStart(2, '0')
  }

  return `#${channel(5)}${channel(3)}${channel(1)}`
}
