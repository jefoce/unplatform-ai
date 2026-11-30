import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import {
  FFMPEG_REQUIRED_FEATURES,
  FFMPEG_VIDEO_TOOLS_REASON,
  type FfmpegFeatureKind,
  parseFfmpegFeature,
} from '@/core/media/ffmpeg-features'

import { execFfmpeg } from './ffmpeg'

export interface FfmpegCapabilities {
  isReady: boolean
  missing: string[]
  reason: string | null
}

function componentNames(output: string): string[] {
  const names: string[] = []

  for (const line of output.split('\n')) {
    const parts = line.trim().split(/\s+/)
    const field = parts[1]

    // The name sits in field two. Demuxers put a comma list there.
    if (isNil(field)) {
      continue
    }

    names.push(...field.split(','))
  }

  return names
}

/**
 * Required entries the four list commands do not report.
 * Each entry keeps its kind so the log names the missing component.
 */
export function missingFfmpegFeatures(lists: Record<FfmpegFeatureKind, string>): string[] {
  const known: Record<FfmpegFeatureKind, Set<string>> = {
    demuxer: new Set(componentNames(lists.demuxer)),
    muxer: new Set(componentNames(lists.muxer)),
    decoder: new Set(componentNames(lists.decoder)),
    encoder: new Set(componentNames(lists.encoder)),
    filter: new Set(componentNames(lists.filter)),
  }

  const missing: string[] = []

  for (const entry of FFMPEG_REQUIRED_FEATURES) {
    const feature = parseFfmpegFeature(entry)

    if (isNil(feature) || !known[feature.kind].has(feature.name)) {
      missing.push(entry)
    }
  }

  return missing
}

async function listComponents(args: string[]): Promise<string> {
  const { error, stdout } = await execFfmpeg({
    args: ['-nostdin', '-hide_banner', ...args],
    timeoutMs: FFMPEG_TIMEOUTS.probe,
  })

  if (error?.code === 'ENOENT') {
    throw new Error('ffmpeg binary not found')
  }

  return stdout
}

/**
 * Reads the live binary. A replaced ffmpeg is seen on the next call.
 */
export async function readFfmpegCapabilities(): Promise<FfmpegCapabilities> {
  try {
    const [demuxers, muxers, decoders, encoders, filters] = await Promise.all([
      listComponents(['-demuxers']),
      listComponents(['-muxers']),
      listComponents(['-decoders']),
      listComponents(['-encoders']),
      listComponents(['-filters']),
    ])

    const missing = missingFfmpegFeatures({
      demuxer: demuxers,
      muxer: muxers,
      decoder: decoders,
      encoder: encoders,
      filter: filters,
    })

    if (isEmpty(missing)) {
      return { isReady: true, missing, reason: null }
    }

    return { isReady: false, missing, reason: FFMPEG_VIDEO_TOOLS_REASON }
  } catch {
    return { isReady: false, missing: ['ffmpeg'], reason: FFMPEG_VIDEO_TOOLS_REASON }
  }
}

let pending: Promise<FfmpegCapabilities> | null = null

/**
 * Runs the component list commands once per process.
 * The queue resumes before this resolves, so callers await it only on video runs.
 */
export function ffmpegCapabilities(): Promise<FfmpegCapabilities> {
  if (isNil(pending)) {
    pending = readFfmpegCapabilities()
  }

  return pending
}
