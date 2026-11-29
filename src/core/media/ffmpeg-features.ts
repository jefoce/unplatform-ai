import { isOneOf } from '../guards'

export const FFMPEG_FEATURE_KINDS = ['demuxer', 'muxer', 'decoder', 'encoder', 'filter'] as const

export type FfmpegFeatureKind = (typeof FFMPEG_FEATURE_KINDS)[number]

/**
 * Every ffmpeg component the app spawns, one `kind name` entry per line.
 * verify.sh reads the same lines, so the shape stays flat.
 */
export const FFMPEG_REQUIRED_FEATURES = [
  'demuxer mov',
  'demuxer matroska',
  'demuxer mp3',
  'demuxer wav',
  'demuxer aac',
  'demuxer ogg',
  'demuxer flac',
  'demuxer image2',
  'demuxer png_pipe',
  'demuxer jpeg_pipe',
  'demuxer webp_pipe',
  'demuxer rawvideo',
  'muxer mp4',
  'muxer mov',
  'muxer ipod',
  'muxer image2',
  'muxer null',
  'muxer rawvideo',
  'decoder h264',
  'decoder hevc',
  'decoder av1',
  'decoder vp8',
  'decoder vp9',
  'decoder prores',
  'decoder dnxhd',
  'decoder mpeg4',
  'decoder aac',
  'decoder alac',
  'decoder mp3',
  'decoder mp3float',
  'decoder ac3',
  'decoder eac3',
  'decoder opus',
  'decoder vorbis',
  'decoder flac',
  'decoder pcm_s16le',
  'decoder pcm_s24le',
  'decoder pcm_s32le',
  'decoder pcm_f32le',
  'decoder pcm_f64le',
  'decoder pcm_u8',
  'decoder png',
  'decoder mjpeg',
  'decoder webp',
  'decoder wrapped_avframe',
  'decoder rawvideo',
  'encoder libx264',
  'encoder aac',
  'encoder png',
  'encoder mjpeg',
  'encoder wrapped_avframe',
  'encoder rawvideo',
  'filter scale',
  'filter format',
  'filter null',
  'filter anull',
  'filter aformat',
  'filter aresample',
  'filter trim',
  'filter atrim',
  'filter setpts',
  'filter asetpts',
  'filter copy',
  'filter acopy',
  'filter testsrc2',
  'filter sine',
  'filter color',
  'filter split',
  'filter drawbox',
  'filter overlay',
  'filter transpose',
  'filter hflip',
  'filter vflip',
  'filter fps',
] as const

export interface FfmpegFeature {
  kind: FfmpegFeatureKind
  name: string
}

/**
 * Copy shown when the installed ffmpeg is missing a component.
 */
export const FFMPEG_VIDEO_TOOLS_REASON = 'Video tools need an updated ffmpeg'

/**
 * Splits one `kind name` entry, or null when it is malformed.
 */
export function parseFfmpegFeature(entry: string): FfmpegFeature | null {
  const space = entry.indexOf(' ')

  if (space < 1) {
    return null
  }

  const kind = entry.slice(0, space)
  const name = entry.slice(space + 1)

  if (!isOneOf(FFMPEG_FEATURE_KINDS, kind) || name === '') {
    return null
  }

  return { kind, name }
}
