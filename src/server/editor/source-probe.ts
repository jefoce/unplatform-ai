import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

import { captureStderr } from '../media/ffmpeg'

export interface SourceProbe {
  hasAudio: boolean
  isMono: boolean
  durationSec: number | null
  size: PixelSize | null
  videoCodec: string | null

  /** Value for `in_color_matrix`. */
  matrix: string
}

const HD_HEIGHT = 720
const HD_WIDTH = 1280

function videoLine(stderr: string): string {
  const found = stderr.split('\n').find((line) => {
    return line.includes('Video:')
  })

  return found ?? ''
}

function durationOf(stderr: string): number | null {
  const match = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(stderr)

  if (isNil(match)) {
    return null
  }

  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

/** Phones store portrait video as landscape plus a quarter turn. ffmpeg turns it on read. */
function shownSize(stderr: string, line: string): PixelSize | null {
  const match = /\b(\d{2,5})x(\d{2,5})\b/.exec(line)

  if (isNil(match)) {
    return null
  }

  const size = { width: Number(match[1]), height: Number(match[2]) }
  const isTurned = /rotation of -?(?:90|270)/.test(stderr)

  if (isTurned) {
    return { width: size.height, height: size.width }
  }

  return size
}

/** Files without a color tag follow the usual rule: HD is BT.709, smaller is BT.601. */
function matrixOf(line: string, size: PixelSize | null): string {
  const isTagged = /\((?:tv|pc)?,?\s*(?:bt709|bt470bg|smpte170m|bt2020)/.test(line)

  if (isTagged || isNil(size)) {
    return 'auto'
  }

  const isHd = size.height >= HD_HEIGHT || size.width >= HD_WIDTH

  if (isHd) {
    return 'bt709'
  }

  return 'bt601'
}

export async function probeSource(file: string): Promise<SourceProbe> {
  const stderr = await captureStderr(['-i', file])
  const line = videoLine(stderr)
  const size = shownSize(stderr, line)

  return {
    hasAudio: stderr.includes('Audio:'),
    isMono: /Audio:.*\bmono\b/.test(stderr),
    durationSec: durationOf(stderr),
    size,
    videoCodec: /Video: (\w+)/.exec(line)?.[1] ?? null,
    matrix: matrixOf(line, size),
  }
}
