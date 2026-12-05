import 'server-only'

import { FFMPEG_TIMEOUTS, PREVIEW_WIDTH } from '@/core/constants'

import { extractFrame, probeMedia, runFfmpeg, verifyFrame } from './ffmpeg'

interface ExtractBoundaryFrameParams {
  videoPath: string
  at: 'first' | 'last'
  outPath: string
}

/**
 * Writes the first or last frame of a video.
 * The first frame uses the video width, the last is a single decoded frame.
 */
export async function extractBoundaryFrame(params: ExtractBoundaryFrameParams): Promise<void> {
  const { videoPath, at, outPath } = params

  if (at === 'first') {
    const probe = await probeMedia(videoPath)

    await extractFrame({
      videoPath,
      atSec: 0,
      width: probe.width ?? PREVIEW_WIDTH,
      outPath,
    })

    return
  }

  await runFfmpeg({
    args: ['-sseof', '-1', '-i', videoPath, '-update', '1', '-q:v', '1', '-y', outPath],
    timeoutMs: FFMPEG_TIMEOUTS.frame,
  })

  await verifyFrame(outPath)
}
