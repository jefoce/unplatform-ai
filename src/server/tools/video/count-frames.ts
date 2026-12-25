import 'server-only'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'

import { captureStderr } from '../../media/ffmpeg'
import { expectedFrameCount, type VideoInfo } from './frames'

/** `count` is the number of packets, one for each frame of a video. */
interface TrackEnd {
  count: number
  endSec: number
}

/** Room for frames that are stored in another order than they are shown. */
const ORDER_FRAMES = 4

/** Sound and picture of one file rarely end at the same moment. */
const END_SLACK_SEC = 1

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

/**
 * Frames the decoder will give. The length of a file is no help when its sound is longer than
 * its picture, so this counts the frames in the file, which takes no decoding.
 */
export async function countFrames(sourcePath: string, meta: VideoInfo): Promise<number> {
  const estimate = expectedFrameCount(meta)
  const video = await runTrack(sourcePath, ['-map', '0:v:0', '-c', 'copy'])

  if (isNil(video) || video.count === 0) {
    return estimate
  }

  if (!(await isWhole({ sourcePath, meta, videoEnd: video.endSec }))) {
    return estimate
  }

  // A trimmed clip still holds the frames before its start. Only decoding leaves them out.
  if (video.count - video.endSec * meta.fps > ORDER_FRAMES) {
    const shown = await runTrack(sourcePath, ['-map', '0:v:0', '-fps_mode', 'passthrough'])

    return shown?.count ?? video.count
  }

  return video.count
}
