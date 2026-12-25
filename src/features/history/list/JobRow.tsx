'use client'

import { compact, isNil } from 'lodash-es'
import {
  Boxes,
  Download,
  Film,
  Image as ImageIcon,
  type LucideIcon,
  Pause,
  RotateCcw,
  Wand2,
  X,
} from 'lucide-react'

import { progressView } from '@/core/progress'
import { IconButton } from '@/ui/IconButton'

import { ordinalOf } from './job-status'
import { type JobCategory, type JobEntry } from './job-types'
import { JobProgressMark } from './JobProgressMark'

const THUMB_CLASSES =
  'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2 text-fg-3'

const FALLBACK_ICONS = {
  video: Film,
  image: ImageIcon,
  tools: Wand2,
  downloads: Boxes,
} satisfies Record<JobCategory, LucideIcon>

/** An MLX download keeps what it has, and goes on from Settings. */
function canPause(entry: JobEntry): boolean {
  return entry.cancel?.kind === 'transfer' && entry.cancel.stop.kind === 'mlx'
}

function cancelLabel(entry: JobEntry): string {
  if (!isNil(entry.retry)) {
    return `Dismiss ${entry.title}`
  }

  if (canPause(entry)) {
    return `Pause ${entry.title}`
  }

  return `Cancel ${entry.title}`
}

interface JobRowProps {
  entry: JobEntry
  onOpen: (entry: JobEntry) => void
  onCancel: (entry: JobEntry) => void
  onRetry: (entry: JobEntry) => void
}

/**
 * One job line: thumb, title, status, queue or progress, and Cancel.
 */
export function JobRow(props: JobRowProps) {
  const { entry } = props
  const Fallback = FALLBACK_ICONS[entry.category]
  let queueText: string | null = null

  if (!isNil(entry.queuePosition)) {
    queueText = `${ordinalOf(entry.queuePosition)} in queue`
  }

  const statusLine = compact([entry.statusText, queueText]).join(' · ')
  const progress = progressView(entry)

  const handleOpen = () => {
    if (isNil(entry.target)) {
      return
    }

    props.onOpen(entry)
  }

  const handleCancel = () => {
    props.onCancel(entry)
  }

  const handleRetry = () => {
    props.onRetry(entry)
  }

  const isSave = entry.retry?.kind === 'timeline-save'
  const RetryIcon = isSave ? Download : RotateCcw
  const retryVerb = isSave ? 'Save' : 'Run again'
  const isPause = canPause(entry)
  const CancelIcon = isPause ? Pause : X

  return (
    <li
      data-job-row={entry.id}
      className="flex items-center gap-2 rounded-control p-1.5 transition hover:bg-hover"
    >
      <button
        type="button"
        data-job-open=""
        disabled={isNil(entry.target)}
        onClick={handleOpen}
        className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default"
      >
        <span className={THUMB_CLASSES}>
          {isNil(entry.thumbSrc) && <Fallback size={18} aria-hidden />}
          {!isNil(entry.thumbSrc) && (
            <img src={entry.thumbSrc} alt="" className="size-full object-cover" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-xs text-fg">{entry.title}</span>
          <span className="truncate text-xxs text-fg-3">{statusLine}</span>
        </span>
      </button>

      <JobProgressMark
        isActive={entry.isActive}
        group={entry.group}
        view={progress}
        label={entry.title}
      />

      {!isNil(entry.retry) && (
        <IconButton label={`${retryVerb} ${entry.title}`} size="sm" onClick={handleRetry}>
          <RetryIcon size={14} aria-hidden />
        </IconButton>
      )}

      {!isNil(entry.cancel) && (
        <IconButton label={cancelLabel(entry)} size="sm" onClick={handleCancel}>
          <CancelIcon size={14} aria-hidden />
        </IconButton>
      )}
    </li>
  )
}
