import { z } from 'zod'

import type { PixelSize } from '../media/geometry'
import { CANVAS_EDGE_MAX } from './canvas-sizes'
import { changeFps } from './retime'
import { projectDurationSec } from './timeline-math'
import type { EditorProject } from './types'

export const EXPORT_FORMATS = ['mp4', 'mov', 'gif', 'wav'] as const

export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** Short side of the picture in pixels. `project` keeps the canvas size. */
export const EXPORT_EDGES = ['project', '480', '720', '1080', '1440', '2160'] as const

export type ExportEdge = (typeof EXPORT_EDGES)[number]

export const EXPORT_RATES = ['project', '24', '25', '30', '50', '60'] as const

export type ExportRate = (typeof EXPORT_RATES)[number]

/** `bitrate` aims at a file size. The others aim at a look and let the size follow. */
export const EXPORT_QUALITIES = ['small', 'medium', 'high', 'best', 'bitrate'] as const

export type ExportQuality = (typeof EXPORT_QUALITIES)[number]

/** Time the encoder may spend. Slower makes a smaller file of the same quality. */
export const EXPORT_EFFORTS = ['fast', 'normal', 'slow'] as const

export type ExportEffort = (typeof EXPORT_EFFORTS)[number]

export const PRORES_KINDS = ['lt', 'standard', 'hq'] as const

export type ProresKind = (typeof PRORES_KINDS)[number]

export const AUDIO_KBPS = ['96', '128', '192', '256', '320'] as const

export type AudioKbps = (typeof AUDIO_KBPS)[number]

export const SAMPLE_RATES = ['44100', '48000'] as const

export type SampleRate = (typeof SAMPLE_RATES)[number]

export const WAV_BITS = ['16', '24'] as const

export type WavBits = (typeof WAV_BITS)[number]

export const GIF_WIDTHS = ['320', '480', '640', '800', '1080'] as const

export type GifWidth = (typeof GIF_WIDTHS)[number]

export const GIF_RATES = ['8', '12', '15', '20', '25'] as const

export type GifRate = (typeof GIF_RATES)[number]

export const VIDEO_MBPS_MIN = 1
export const VIDEO_MBPS_MAX = 100

export const ExportSettingsSchema = z.object({
  format: z.enum(EXPORT_FORMATS).default('mp4'),
  edge: z.enum(EXPORT_EDGES).default('project'),
  rate: z.enum(EXPORT_RATES).default('project'),
  quality: z.enum(EXPORT_QUALITIES).default('high'),
  videoMbps: z.number().min(VIDEO_MBPS_MIN).max(VIDEO_MBPS_MAX).default(12),
  effort: z.enum(EXPORT_EFFORTS).default('normal'),
  hasSound: z.boolean().default(true),
  audioKbps: z.enum(AUDIO_KBPS).default('192'),
  sampleRate: z.enum(SAMPLE_RATES).default('48000'),
  prores: z.enum(PRORES_KINDS).default('hq'),
  wavBits: z.enum(WAV_BITS).default('16'),
  gifWidth: z.enum(GIF_WIDTHS).default('640'),
  gifRate: z.enum(GIF_RATES).default('12'),
  isLooping: z.boolean().default(true),
})

export type ExportSettings = z.infer<typeof ExportSettingsSchema>

export const DEFAULT_EXPORT: ExportSettings = ExportSettingsSchema.parse({})

/** Steps of x264. Six more is about half the size. */
const CRF = { small: 26, medium: 22, high: 18, best: 14 } satisfies Record<
  Exclude<ExportQuality, 'bitrate'>,
  number
>

const PRESETS = { fast: 'veryfast', normal: 'medium', slow: 'slow' } satisfies Record<
  ExportEffort,
  string
>

const PRORES_PROFILES = { lt: '1', standard: '2', hq: '3' } satisfies Record<ProresKind, string>

const COLOR_ARGS = [
  ...['-colorspace', 'bt709', '-color_primaries', 'bt709'],
  ...['-color_trc', 'bt709', '-color_range', 'tv'],
]

function rateArgs(settings: ExportSettings): string[] {
  const { quality, videoMbps } = settings

  if (quality !== 'bitrate') {
    return ['-crf', String(CRF[quality])]
  }

  // Short peaks may go half as high again. Without a limit a player can run dry.
  const peak = videoMbps * 1.5

  return ['-b:v', `${videoMbps}M`, '-maxrate', `${peak}M`, '-bufsize', `${videoMbps * 2}M`]
}

function soundArgs(settings: ExportSettings): string[] {
  const { format, hasSound, audioKbps, sampleRate, wavBits } = settings

  if (format === 'wav') {
    return ['-c:a', `pcm_s${wavBits}le`, '-ar', sampleRate]
  }

  if (!hasSound || format === 'gif') {
    return []
  }

  if (format === 'mov') {
    return ['-c:a', 'pcm_s16le', '-ar', sampleRate]
  }

  return ['-c:a', 'aac', '-b:a', `${audioKbps}k`, '-ar', sampleRate]
}

/** Encoder options of the finished file. */
export function encoderArgs(settings: ExportSettings): string[] {
  const { format, effort, prores, isLooping } = settings
  const sound = soundArgs(settings)

  switch (format) {
    case 'mp4': {
      const video = ['-c:v', 'libx264', '-preset', PRESETS[effort], ...rateArgs(settings)]

      return [...video, ...COLOR_ARGS, ...sound, '-movflags', '+faststart']
    }

    case 'mov': {
      return ['-c:v', 'prores_ks', '-profile:v', PRORES_PROFILES[prores], ...COLOR_ARGS, ...sound]
    }

    case 'gif': {
      const loops = isLooping ? '0' : '-1'

      return ['-loop', loops]
    }

    case 'wav': {
      return sound
    }
  }
}

export function hasExportPicture(settings: ExportSettings): boolean {
  return settings.format !== 'wav'
}

export function hasExportSound(settings: ExportSettings): boolean {
  return settings.format === 'wav' || (settings.format !== 'gif' && settings.hasSound)
}

function even(value: number): number {
  return Math.round(value / 2) * 2
}

/** Picture size of the file. Both sides stay even, as H.264 needs. */
function exportSize(size: PixelSize, settings: ExportSettings): PixelSize {
  const { width, height } = size
  const { format, edge, gifWidth } = settings
  let scale = 1

  if (format === 'gif') {
    scale = Number(gifWidth) / width
  } else if (edge !== 'project') {
    scale = Math.min(
      Number(edge) / Math.min(width, height),
      CANVAS_EDGE_MAX / Math.max(width, height),
    )
  }

  return { width: even(width * scale), height: even(height * scale) }
}

/**
 * The project as it is rendered. Every clip is drawn at the final size and rate,
 * so a larger export is sharper and a faster one is smoother, not only stretched.
 */
export function exportProject(project: EditorProject, settings: ExportSettings): EditorProject {
  const size = exportSize(project.size, settings)
  const sized = { ...project, size }

  if (settings.format === 'gif') {
    return changeFps(sized, Number(settings.gifRate))
  }

  if (settings.rate === 'project' || settings.format === 'wav') {
    return sized
  }

  return changeFps(sized, Number(settings.rate))
}

/** File size in bytes when the settings fix it. Null when it depends on the picture. */
export function exportBytes(project: EditorProject, settings: ExportSettings): number | null {
  const { format, quality, videoMbps, audioKbps, sampleRate, wavBits } = settings
  const seconds = projectDurationSec(project)

  if (format === 'wav') {
    return Math.round((Number(sampleRate) * 2 * Number(wavBits) * seconds) / 8)
  }

  if (format === 'mp4' && quality === 'bitrate') {
    const sound = Number(settings.hasSound) * Number(audioKbps) * 1000

    return Math.round(((videoMbps * 1_000_000 + sound) * seconds) / 8)
  }

  return null
}
