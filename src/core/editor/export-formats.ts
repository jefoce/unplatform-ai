import type { ExportFormat } from './export-settings'

/** Fast and light, for the preview in memory. Keyframes sit close, so it starts and seeks at once. */
export const PREVIEW_ARGS = [
  ...['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-g', '12', '-bf', '0'],
  ...['-movflags', '+faststart'],
]

interface ExportFormatInfo {
  label: string
  detail: string
}

export const EXPORT_FORMAT_INFO = {
  mp4: { label: 'MP4', detail: 'H.264, for sharing. Saved to History' },
  mov: { label: 'MOV', detail: 'ProRes, for other editors. Large file' },
  gif: { label: 'GIF', detail: 'Moving picture without sound' },
  wav: { label: 'WAV', detail: 'Sound only' },
} satisfies Record<ExportFormat, ExportFormatInfo>
