import { describe, expect, it } from 'vitest'

import {
  FFMPEG_REQUIRED_FEATURES,
  type FfmpegFeatureKind,
  parseFfmpegFeature,
} from '@/core/media/ffmpeg-features'
import { missingFfmpegFeatures } from '@/server/media/ffmpeg-capabilities'

function listsWithEveryFeature(): Record<FfmpegFeatureKind, string> {
  const lines: Record<FfmpegFeatureKind, string[]> = {
    demuxer: [],
    muxer: [],
    decoder: [],
    encoder: [],
    filter: [],
  }

  for (const entry of FFMPEG_REQUIRED_FEATURES) {
    const feature = parseFfmpegFeature(entry)

    if (feature === null) {
      continue
    }

    lines[feature.kind].push(` X   ${feature.name} anything`)
  }

  return {
    demuxer: lines.demuxer.join('\n'),
    muxer: lines.muxer.join('\n'),
    decoder: lines.decoder.join('\n'),
    encoder: lines.encoder.join('\n'),
    filter: lines.filter.join('\n'),
  }
}

describe('missingFfmpegFeatures', () => {
  it('accepts a build that reports every entry', () => {
    expect(missingFfmpegFeatures(listsWithEveryFeature())).toEqual([])
  })

  it('reports a component the build leaves out', () => {
    const lists = listsWithEveryFeature()

    lists.demuxer = lists.demuxer.replace('rawvideo', '')

    expect(missingFfmpegFeatures(lists)).toEqual(['demuxer rawvideo'])
  })

  it('reads a demuxer comma list', () => {
    const lists = listsWithEveryFeature()

    lists.demuxer = `${lists.demuxer.replace('rawvideo', '')}\n D   mov,rawvideo,matroska packages`

    expect(missingFfmpegFeatures(lists)).not.toContain('demuxer rawvideo')
  })
})
