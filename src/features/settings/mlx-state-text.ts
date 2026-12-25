import type { MlxModelView } from '@/core/mlx/installed-model'
import { formatBytes } from '@/lib/format'

export function isMlxMoving(model: MlxModelView): boolean {
  return model.state === 'downloading' || model.state === 'queued'
}

/** Size of an installed file, or how far its download is. */
export function mlxStateText(model: MlxModelView): string {
  const total = formatBytes(model.bytesTotal)

  if (model.state === 'installed') {
    return total
  }

  const moved = `${formatBytes(model.bytesDone)} of ${total}`

  if (model.state === 'paused') {
    return `Paused · ${moved}`
  }

  if (model.state === 'queued') {
    return `Waiting · ${moved}`
  }

  // Every byte is here, and the hash of a large file takes a few seconds.
  if (model.state === 'downloading' && model.bytesDone >= model.bytesTotal) {
    return `Checking the files · ${total}`
  }

  return moved
}
