import { isEmpty, isNil } from 'lodash-es'

import { type ColorStop, parseRingStops } from './pending-paint'
import type { Tone } from './status-tone'

export interface PendingPalette {
  active: string
  waiting: string
  failed: string
  accentStops: ColorStop[]
  highlight: string
}

interface PendingGlowColors {
  accent: string
  gray: string
  red: string
}

interface PendingConicStops {
  accent: ColorStop[]
  gray: ColorStop[]
  red: ColorStop[] | null
}

function readCssVariable(name: string, depth = 0): string {
  if (typeof document === 'undefined' || depth > 8) {
    return ''
  }

  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()

  if (isEmpty(raw)) {
    return ''
  }

  return raw.replaceAll(/var\(\s*(--[\w-]+)\s*\)/g, (_match, reference: string) => {
    return readCssVariable(reference, depth + 1)
  })
}

export function readPendingPalette(): PendingPalette | null {
  const accentStops = parseRingStops(readCssVariable('--accent-ring-stops'))

  if (isNil(accentStops)) {
    return null
  }

  const active = readCssVariable('--status-active')
  const waiting = readCssVariable('--status-waiting')
  const failed = readCssVariable('--status-failed')
  const middle = accentStops[Math.floor(accentStops.length / 2)]
  let highlight = ''

  if (!isNil(middle)) {
    highlight = middle.color
  }

  if (isEmpty(active) || isEmpty(waiting) || isEmpty(failed) || isEmpty(highlight)) {
    return null
  }

  return { active, waiting, failed, accentStops, highlight }
}

export function conicStopsForTone(tone: Tone, palette: PendingPalette): ColorStop[] | null {
  const stops: PendingConicStops = {
    accent: palette.accentStops,
    gray: [
      { offset: 0, color: palette.waiting },
      { offset: 0.5, color: palette.highlight },
      { offset: 1, color: palette.waiting },
    ],
    red: null,
  }

  return stops[tone]
}

export function glowBaseColor(tone: Tone, palette: PendingPalette): string {
  const colors: PendingGlowColors = {
    accent: palette.active,
    gray: palette.waiting,
    red: palette.failed,
  }

  return colors[tone]
}

export function paletteSignature(palette: PendingPalette): string {
  const stops = palette.accentStops.map((stop) => {
    return `${stop.color}@${String(stop.offset)}`
  })

  return [palette.active, palette.waiting, palette.failed, palette.highlight, ...stops].join('|')
}
