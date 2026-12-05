import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { isOneOf } from '@/core/guards'
import {
  FFMPEG_FEATURE_KINDS,
  FFMPEG_REQUIRED_FEATURES,
  type FfmpegFeature,
  type FfmpegFeatureKind,
  parseFfmpegFeature,
} from '@/core/media/ffmpeg-features'

const ROOT = process.cwd()

function readProfile(name: string): string {
  return fs.readFileSync(path.join(ROOT, 'scripts/ffmpeg', name), 'utf8')
}

function enabledFeatures(profile: string): Record<FfmpegFeatureKind, string[]> {
  const features: Record<FfmpegFeatureKind, string[]> = {
    demuxer: [],
    muxer: [],
    decoder: [],
    encoder: [],
    filter: [],
  }

  for (const line of profile.split('\n')) {
    const match = /^--enable-(demuxer|muxer|decoder|encoder|filter)=(.+)$/.exec(line)
    const kind = match?.[1]
    const names = match?.[2]

    if (match === null || !isOneOf(FFMPEG_FEATURE_KINDS, kind) || names === undefined) {
      continue
    }

    features[kind].push(...names.split(','))
  }

  return features
}

function parsedFeatures(): FfmpegFeature[] {
  const features: FfmpegFeature[] = []

  for (const entry of FFMPEG_REQUIRED_FEATURES) {
    const feature = parseFfmpegFeature(entry)

    expect(feature).not.toBeNull()

    if (feature !== null) {
      features.push(feature)
    }
  }

  return features
}

describe('required ffmpeg features', () => {
  it('parses every entry', () => {
    expect(parsedFeatures()).toHaveLength(FFMPEG_REQUIRED_FEATURES.length)
  })

  it('enables every entry in the minimal profile', () => {
    const enabled = enabledFeatures(readProfile('profile-minimal.txt'))

    for (const feature of parsedFeatures()) {
      expect(enabled[feature.kind]).toContain(feature.name)
    }
  })

  it('keeps rawvideo in every component the video tools spawn', () => {
    const kinds = parsedFeatures()
      .filter((feature) => {
        return feature.name === 'rawvideo'
      })
      .map((feature) => {
        return feature.kind
      })
      .sort()

    const expected = FFMPEG_FEATURE_KINDS.filter((kind) => {
      return kind !== 'filter'
    }).sort()

    expect(kinds).toEqual([...expected])
  })

  it('leaves the full profile able to include rawvideo', () => {
    expect(readProfile('profile-full.txt')).not.toContain('--disable-everything')
  })

  it('reads the shared list in verify.sh', () => {
    const verify = fs.readFileSync(path.join(ROOT, 'scripts/ffmpeg/verify.sh'), 'utf8')

    expect(verify).toContain('ffmpeg-features.ts')
    expect(verify).toContain('feature_entries')
  })
})
