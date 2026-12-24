import { formatBytes } from '@/lib/format'

export function downloadSizeText(bytesLeft: number): string {
  if (bytesLeft === 0) {
    return 'Already on this Mac'
  }

  return formatBytes(bytesLeft)
}
