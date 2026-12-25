import 'server-only'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS, VIDEO_TOOL_MAX_FRAMES } from '@/core/constants'

import { captureStderr } from '../../media/ffmpeg'
import { decodeColorArgs, type VideoColor } from './color'
import { paceArgs } from './frame-pace'
import { expectedFrameCount, probeVideo, type VideoInfo } from './frames'

/** `fps` of `meta` is the even rate the frames are read and written at. */
export interface VideoSchedule {
  meta: VideoInfo

  /** Frames the decoder gives at that rate. */
  totalFrames: number
}

interface TrackEnd {
  count: number
  endSec: number
}

/** Rates cameras and editors use. ffmpeg prints them with two digits only. */
const COMMON_RATES = [12, 15, 24_000 / 1001, 24, 25, 30_000 / 1001, 30, 48, 50, 60_000 / 1001, 60]

const RATE_SLACK = 0.006

/** Sound and picture of one file rarely end at the same moment. */
const END_SLACK_SEC = 1

function commonRate(fps: number): number | undefined {
  return COMMON_RATES.find((rate) => {
    return Math.abs(rate - fps) < RATE_SLACK
  })
}

function lastMatch(text: string, pattern: RegExp): RegExpMatchArray | null {
  return [...text.matchAll(pattern)].at(-1) ?? null
}

async function runTrack(sourcePath: string, args: readonly string[]): Promise<TrackEnd | null> {
  const stderr = await captureStderr(
    ['-hide_banner', '-stats', '-i', sourcePath, ...args, '-f', 'null', '-'],
    FFMPEG_TIMEOUTS.videoExtract,
  )

  const frame = lastMatch(stderr, /frame=\s*(\d+)/g)
  const time = lastMatch(stderr, /time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)

  if (isNil(time)) {
    return null
  }

  const endSec = Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3])

  return { count: Number(frame?.[1] ?? 0), endSec }
}

interface DecodeParams {
  sourcePath: string
  color: VideoColor
  fps?: number
}

/**
 * Decodes the picture with the arguments a tool uses. Even the color filter moves the first
 * frame in some versions of ffmpeg. Stops right after the limit, so a film costs little.
 */
function decodeAt(params: DecodeParams): Promise<TrackEnd | null> {
  const { sourcePath, color, fps } = params

  return runTrack(sourcePath, [
    ...['-map', '0:v:0', ...decodeColorArgs(color), ...paceArgs({ fps })],
    ...['-frames:v', String(VIDEO_TOOL_MAX_FRAMES + 1)],
  ])
}

interface WholeParams {
  sourcePath: string
  meta: VideoInfo

  /** Second at which the picture ends. */
  videoEnd: number
}

/** False for a file that stops before the length it claims, such as a broken download. */
async function isWhole(params: WholeParams): Promise<boolean> {
  const { sourcePath, meta, videoEnd } = params

  const isNear = (endSec: number): boolean => {
    return endSec >= meta.durationSec - END_SLACK_SEC
  }

  if (isNear(videoEnd) || !meta.hasAudio) {
    return isNear(videoEnd)
  }

  const audio = await runTrack(sourcePath, ['-map', '0:a:0', '-c', 'copy'])

  return !isNil(audio) && isNear(audio.endSec)
}

/** An average of uneven frames is no rate. The next one screens use loses the least. */
function evenRate(meta: VideoInfo): number {
  const known = commonRate(meta.fps) ?? commonRate(meta.baseFps ?? 0)

  if (!isNil(known)) {
    return known
  }

  const rate = meta.fps > 30 ? 60 : 30

  return rate
}

/**
 * One even schedule for reading and writing a video. Raw frames carry no time, so a video with
 * uneven frames would run away from its sound. At an even rate a frame repeats where the next
 * one comes late. The frames are counted by the same decoding the tool does afterwards.
 */
export async function scheduleVideo(sourcePath: string): Promise<VideoSchedule> {
  const probed = await probeVideo(sourcePath)
  const { color } = probed
  const fps = commonRate(probed.fps) ?? probed.fps

  const [stored, paced] = await Promise.all([
    decodeAt({ sourcePath, color }),
    decodeAt({ sourcePath, color, fps }),
  ])

  let meta = { ...probed, fps }
  let shown = paced

  // The same number at a steady rate means that the frames were even all along.
  if (!isNil(stored) && !isNil(paced) && Math.abs(stored.count - paced.count) > 1) {
    const rate = evenRate(probed)

    meta = { ...probed, fps: rate }

    if (rate !== fps) {
      shown = await decodeAt({ sourcePath, color, fps: rate })
    }
  }

  const estimate = expectedFrameCount(meta)

  if (isNil(shown) || shown.count === 0) {
    return { meta, totalFrames: estimate }
  }

  const isLong = shown.count > VIDEO_TOOL_MAX_FRAMES

  if (isLong) {
    return { meta, totalFrames: Math.max(shown.count, estimate) }
  }

  // The claimed length makes the run fail with the frames that are missing.
  if (!(await isWhole({ sourcePath, meta, videoEnd: shown.endSec }))) {
    return { meta, totalFrames: estimate }
  }

  return { meta, totalFrames: shown.count }
}
