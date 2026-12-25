import { MLX_UPDATE_FAILED_TEXT } from './provider-errors/app'
import type {
  JobStatus,
  RecordDownload,
  RecordProgress,
  RecordSubmit,
} from './schemas/generation-record'
import type { StatusKey } from './status-help'

const STATUS_KEYS: Record<JobStatus, StatusKey> = {
  submitting: 'processing',
  pending: 'pending',
  in_progress: 'generating',
  completed: 'completed',
  failed: 'failed',
  cancelled: 'cancelled',
  expired: 'expired',
  unknown: 'unknown',
}

interface StatusHelpRecord {
  status: JobStatus
  submit?: RecordSubmit
  download?: RecordDownload
  progress?: RecordProgress
  error?: string
}

/** Waiting keys for a custom job that has not started on the model yet. */
function waitingKey(record: StatusHelpRecord): StatusKey | null {
  const waitingOn = record.progress?.waitingOn

  if (waitingOn === 'comfyui_busy') {
    return 'waiting_comfyui'
  }

  if (waitingOn === 'pack_queue') {
    return 'queued_n'
  }

  return null
}

function activeKey(record: StatusHelpRecord, status: JobStatus): StatusKey {
  // Every answer of the endpoint clears the error, so a queue position beside it is an old one.
  if (record.error?.includes(MLX_UPDATE_FAILED_TEXT) === true) {
    return 'engine_update_failed'
  }

  if (record.error?.includes('comfy_unavailable') === true) {
    return 'endpoint_unreachable'
  }

  return waitingKey(record) ?? STATUS_KEYS[status]
}

/** Current visual state, including submit stages, waiting states and the download. */
export function statusHelpKey(record: StatusHelpRecord): StatusKey {
  if (record.download) {
    return 'downloading'
  }

  if (record.status === 'submitting') {
    const stage = record.submit?.stage

    if (stage === 'uploading' || stage === 'sending') {
      return stage
    }

    return 'processing'
  }

  if (record.status === 'pending' || record.status === 'in_progress') {
    return activeKey(record, record.status)
  }

  return STATUS_KEYS[record.status]
}
