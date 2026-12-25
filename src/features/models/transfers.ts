import { isNil } from 'lodash-es'

import type { EnginePacksResponse } from '@/core/engines/engine-types'
import type { MlxModelView, MlxStatusResponse } from '@/core/mlx/installed-model'
import { formatBytes } from '@/lib/format'
import type { UpdateStatus } from '@/lib/update-store'

interface MlxTransferStop {
  kind: 'mlx'
  modelId: string
}

interface PackTransferStop {
  kind: 'pack'
  packId: string
}

/** What ends a transfer. An MLX download only pauses and keeps what it has. */
export type TransferStop = MlxTransferStop | PackTransferStop

/** One download beside the built-in models, which Jobs lists on its own. */
export interface Transfer {
  id: string
  title: string
  statusText: string

  /** 0 to 100, or null when nobody knows. */
  progress: number | null
  isWaiting: boolean
  stop: TransferStop | null
}

interface ByteProgress {
  done: number
  total: number
}

function percentOf(bytes: ByteProgress): number | null {
  if (bytes.total <= 0) {
    return null
  }

  return (bytes.done / bytes.total) * 100
}

/** Every byte can be here while the hash of a large file is still computed. */
function statusTextOf(bytes: ByteProgress): string {
  if (bytes.total > 0 && bytes.done >= bytes.total) {
    return 'Checking the files'
  }

  return `Downloading, ${formatBytes(bytes.done)} of ${formatBytes(bytes.total)}`
}

function mlxTransfer(model: MlxModelView): Transfer {
  const bytes = { done: model.bytesDone, total: model.bytesTotal }
  const isWaiting = model.state === 'queued'
  const activeText = statusTextOf(bytes)
  const statusText = isWaiting ? 'Waiting' : activeText

  return {
    id: `mlx:${model.id}`,
    title: model.name,
    statusText,
    progress: percentOf(bytes),
    isWaiting,
    stop: { kind: 'mlx', modelId: model.id },
  }
}

export function isMlxTransfer(model: MlxModelView): boolean {
  return model.state === 'downloading' || model.state === 'queued'
}

/** Models and LoRAs for the Mac, and the engine itself. */
export function mlxTransfers(status: MlxStatusResponse | undefined): Transfer[] {
  const transfers = status?.models.filter(isMlxTransfer).map(mlxTransfer) ?? []

  if (status?.engine.state !== 'installing') {
    return transfers
  }

  const bytes = { done: status.engine.bytesDone, total: status.engine.bytesTotal }
  const isMoving = bytes.done > 0 && bytes.done < bytes.total
  const downloadText = statusTextOf(bytes)
  const percent = percentOf(bytes)
  const statusText = isMoving ? downloadText : 'Installing'
  const progress = isMoving ? percent : null

  const engine: Transfer = {
    id: 'mlx-engine',
    title: 'Apple Silicon (MLX) engine',
    statusText,
    progress,
    isWaiting: false,
    stop: null,
  }

  return [engine, ...transfers]
}

/** Engine packs, such as CUDA on Linux. */
export function packTransfers(data: EnginePacksResponse | undefined): Transfer[] {
  const active = data?.packs.filter((pack) => {
    return pack.state === 'downloading' || pack.state === 'verifying'
  })

  return (active ?? []).map((pack) => {
    const bytes = { done: pack.bytesOnDisk, total: pack.totalBytes }
    const isChecking = pack.state === 'verifying'
    const activeText = statusTextOf(bytes)
    const statusText = isChecking ? 'Checking the files' : activeText

    return {
      id: `pack:${pack.id}`,
      title: pack.name,
      statusText,
      progress: percentOf(bytes),
      isWaiting: false,
      stop: { kind: 'pack', packId: pack.id },
    }
  })
}

interface AppUpdateState {
  status: UpdateStatus
  downloaded: number
  total: number | null
}

/** A new version of the app. The system dialog cancels it, so there is no stop here. */
export function updateTransfers(state: AppUpdateState): Transfer[] {
  const { status, downloaded, total } = state

  if (status !== 'downloading' && status !== 'installing') {
    return []
  }

  const isInstalling = status === 'installing'
  const statusText = isInstalling ? 'Installing' : 'Downloading'
  let progress: number | null = null

  if (!isInstalling && !isNil(total)) {
    progress = percentOf({ done: downloaded, total })
  }

  return [
    {
      id: 'app-update',
      title: 'App update',
      statusText,
      progress,
      isWaiting: false,
      stop: null,
    },
  ]
}
