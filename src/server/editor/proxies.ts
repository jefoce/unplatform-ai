import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import type { EditorSourceInfo } from '@/core/editor/api'
import { stereoSteps, tempoSteps } from '@/core/editor/export-sound'
import { PREVIEW_EDGE, type PreviewMode } from '@/core/editor/preview-pieces'
import { analyseSound, type SoundAnalysis } from '@/core/editor/sound-analysis'

import { HttpError } from '../errors'
import { runFfmpeg } from '../media/ffmpeg'
import { cachedFile } from './source-cache'
import { sourceOutput } from './source-output'
import { probeSource } from './source-probe'

export const EDITOR_MEDIA_KINDS = ['video', 'video-hq', 'strip'] as const

export type EditorMediaKind = (typeof EDITOR_MEDIA_KINDS)[number]

/** Cells of a filmstrip. The client picks the nearest one for every spot. */
const STRIP_CELLS = 40
const STRIP_HEIGHT = 96
const PEAK_RATE = 8000
const PEAK_BLOCK = 160
const PEAKS_MAX = 6000
const WAV_HEADER_BYTES = 44

interface VideoProxyParams {
  source: string
  target: string
  mode: PreviewMode
}

/**
 * Small video that every webview can start and seek fast: a keyframe every 12 frames,
 * no B-frames, no sound. With originals WebKit never got in sync.
 */
async function buildVideoProxy(params: VideoProxyParams): Promise<void> {
  const { source, target, mode } = params
  const edge = PREVIEW_EDGE[mode]
  const { matrix } = await probeSource(source)

  const scale = [
    `scale='min(iw,${edge})':'min(ih,${edge})'`,
    'force_original_aspect_ratio=decrease',
    'force_divisible_by=2',
    `in_color_matrix=${matrix}`,
    'out_color_matrix=bt709',
    'out_range=tv',
  ].join(':')

  await runFfmpeg({
    args: [
      ...['-i', source, '-an', '-sn', '-vf', scale, '-pix_fmt', 'yuv420p'],
      ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-g', '12', '-bf', '0'],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
      ...['-movflags', '+faststart', '-y', target],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
  })
}

interface SoundParams {
  source: string
  target: string
  speed: number
}

/** Plain samples after a 44-byte header, so the client can load any part by its byte range. */
async function buildSound(params: SoundParams): Promise<void> {
  const { source, target, speed } = params
  const { isMono } = await probeSource(source)
  const steps = [...stereoSteps(isMono), ...tempoSteps(speed)]

  await runFfmpeg({
    args: [
      ...['-i', source, '-vn', '-sn', '-map', '0:a:0', '-map_metadata', '-1'],
      ...['-af', steps.join(',')],
      ...['-fflags', '+bitexact', '-c:a', 'pcm_s16le', '-y', target],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
  })
}

/** Sound file of a source at one speed. */
export function editorSoundFile(ref: string, speed: number): Promise<string> {
  return cachedFile({
    ref,
    name: `sound-${speed}.wav`,
    build: (source, target) => {
      return buildSound({ source, target, speed })
    },
  })
}

async function buildStrip(source: string, target: string): Promise<void> {
  const { durationSec } = await probeSource(source)

  if (isNil(durationSec) || durationSec <= 0) {
    throw new HttpError(415, 'This file has no length')
  }

  const rate = STRIP_CELLS / durationSec

  await runFfmpeg({
    args: [
      ...['-i', source, '-an', '-frames:v', '1', '-q:v', '5'],
      ...['-vf', `fps=${rate.toFixed(6)},scale=-2:${STRIP_HEIGHT},tile=${STRIP_CELLS}x1`],
      ...['-y', target],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoExtract,
  })
}

interface MediaBuilder {
  name: string
  build: (source: string, target: string) => Promise<void>
}

const BUILDERS = {
  video: {
    name: 'video.mp4',
    build: (source, target) => {
      return buildVideoProxy({ source, target, mode: 'performance' })
    },
  },
  'video-hq': {
    name: 'video-hq.mp4',
    build: (source, target) => {
      return buildVideoProxy({ source, target, mode: 'quality' })
    },
  },
  strip: { name: 'strip.jpg', build: buildStrip },
} satisfies Record<EditorMediaKind, MediaBuilder>

export function editorMediaFile(kind: EditorMediaKind, ref: string): Promise<string> {
  return cachedFile({ ref, ...BUILDERS[kind] })
}

/** Loudest sample of every block, 0 to 1. */
function peaksOf(wav: Buffer): number[] {
  const count = Math.floor((wav.length - WAV_HEADER_BYTES) / 2)
  const block = Math.max(PEAK_BLOCK, Math.ceil(count / PEAKS_MAX))
  const peaks: number[] = []

  for (let start = 0; start < count; start += block) {
    let peak = 0

    for (let at = start; at < Math.min(start + block, count); at += 1) {
      peak = Math.max(peak, Math.abs(wav.readInt16LE(WAV_HEADER_BYTES + at * 2)))
    }

    peaks.push(Math.round((peak / 32768) * 100) / 100)
  }

  return peaks
}

/** Small mono copy of a sound, enough for its waveform and its rhythm. */
async function writePeakSound(source: string, wav: string): Promise<void> {
  await runFfmpeg({
    args: [
      ...['-i', source, '-vn', '-map', '0:a:0', '-ac', '1', '-ar', String(PEAK_RATE)],
      // Without this the header grows by a text block and the samples start later.
      ...['-fflags', '+bitexact', '-c:a', 'pcm_s16le', '-y', wav],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoExtract,
  })
}

async function buildInfo(source: string, target: string): Promise<void> {
  const { hasAudio, durationSec, size } = await probeSource(source)
  let peaks: number[] = []

  if (hasAudio) {
    const wav = `${target}.wav`

    try {
      await writePeakSound(source, wav)

      peaks = peaksOf(await fs.readFile(wav))
    } finally {
      await fs.rm(wav, { force: true })
    }
  }

  const info: Omit<EditorSourceInfo, 'output'> = {
    hasAudio,
    durationSec,
    width: size?.width ?? null,
    height: size?.height ?? null,
    peaks,
  }

  await fs.writeFile(target, JSON.stringify(info), { mode: 0o600 })
}

async function buildAnalysis(source: string, target: string): Promise<void> {
  const { hasAudio } = await probeSource(source)
  let analysis: SoundAnalysis = { beats: [], pauses: [] }

  if (hasAudio) {
    const wav = `${target}.wav`

    try {
      await writePeakSound(source, wav)

      const data = await fs.readFile(wav)
      const count = Math.floor((data.length - WAV_HEADER_BYTES) / 2)

      const samples = Float32Array.from({ length: count }, (_, at) => {
        return data.readInt16LE(WAV_HEADER_BYTES + at * 2) / 32768
      })

      analysis = analyseSound({ samples, rate: PEAK_RATE })
    } finally {
      await fs.rm(wav, { force: true })
    }
  }

  await fs.writeFile(target, JSON.stringify(analysis), { mode: 0o600 })
}

const SoundStretchSchema = z.object({ fromSec: z.number(), toSec: z.number() })

const SoundAnalysisSchema = z.object({
  beats: z.array(z.number()),
  pauses: z.array(SoundStretchSchema),
})

/** Beats and pauses of a source, found on first use. */
export async function editorSoundAnalysis(ref: string): Promise<SoundAnalysis> {
  const file = await cachedFile({ ref, name: 'sound-map.json', build: buildAnalysis })

  return SoundAnalysisSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))
}

const SourceInfoSchema = z.object({
  hasAudio: z.boolean(),
  durationSec: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  peaks: z.array(z.number()),
})

export async function editorSourceInfo(ref: string): Promise<EditorSourceInfo> {
  const file = await cachedFile({ ref, name: 'info.json', build: buildInfo })

  const info = SourceInfoSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))

  // Not in the cache: the version of a link can change while its file stays.
  return { ...info, output: await sourceOutput(ref) }
}
