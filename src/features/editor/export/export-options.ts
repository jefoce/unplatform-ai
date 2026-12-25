import type {
  AudioKbps,
  ExportEdge,
  ExportEffort,
  ExportQuality,
  ExportRate,
  GifRate,
  GifWidth,
  ProresKind,
  SampleRate,
  WavBits,
} from '@/core/editor/export-settings'

export const EDGE_LABELS = {
  project: 'Same as the canvas',
  '480': '480p',
  '720': '720p',
  '1080': '1080p',
  '1440': '1440p',
  '2160': '4K',
} satisfies Record<ExportEdge, string>

export const RATE_LABELS = {
  project: 'Same as the project',
  '24': '24 fps',
  '25': '25 fps',
  '30': '30 fps',
  '50': '50 fps',
  '60': '60 fps',
} satisfies Record<ExportRate, string>

export const QUALITY_LABELS = {
  small: 'Small file',
  medium: 'Medium',
  high: 'High',
  best: 'Best',
  bitrate: 'Set the bitrate',
} satisfies Record<ExportQuality, string>

export const QUALITY_DETAILS = {
  small: 'For messages and mail',
  medium: 'Good for most screens',
  high: 'Hard to tell from the original',
  best: 'For more editing. Very large',
  bitrate: 'For a fixed file size or an upload limit',
} satisfies Record<ExportQuality, string>

export const EFFORT_LABELS = {
  fast: 'Fast, larger file',
  normal: 'Normal',
  slow: 'Slow, smaller file',
} satisfies Record<ExportEffort, string>

export const PRORES_LABELS = {
  lt: '422 LT, smallest',
  standard: '422',
  hq: '422 HQ, best',
} satisfies Record<ProresKind, string>

export const AUDIO_LABELS = {
  '96': '96 kbps',
  '128': '128 kbps',
  '192': '192 kbps',
  '256': '256 kbps',
  '320': '320 kbps',
} satisfies Record<AudioKbps, string>

export const SAMPLE_LABELS = {
  '44100': '44.1 kHz',
  '48000': '48 kHz',
} satisfies Record<SampleRate, string>

export const BITS_LABELS = { '16': '16 bit', '24': '24 bit' } satisfies Record<WavBits, string>

export const GIF_WIDTH_LABELS = {
  '320': '320 px',
  '480': '480 px',
  '640': '640 px',
  '800': '800 px',
  '1080': '1080 px',
} satisfies Record<GifWidth, string>

export const GIF_RATE_LABELS = {
  '8': '8 fps',
  '12': '12 fps',
  '15': '15 fps',
  '20': '20 fps',
  '25': '25 fps',
} satisfies Record<GifRate, string>
