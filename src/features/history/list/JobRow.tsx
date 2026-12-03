'use client'

import { compact, isNil } from 'lodash-es'
import { Boxes, Film, Image as ImageIcon, type LucideIcon, RotateCcw, Wand2, X } from 'lucide-react'

import { progressView } from '@/core/progress'
import { IconButton } from '@/ui/IconButton'
import { ProgressMark } from '@/ui/ProgressMark'

import { ordinalOf } from './job-status'
import { type JobCategory, type JobEntry } from './job-types'

const THUMB_CLASSES =
  'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control bg-surface-2 text-fg-3'

const FALLBACK_ICONS = {
  video: Film,
  image: ImageIcon,
  tools: Wand2,
  downloads: Boxes,
} satisfies Record<JobCategory, LucideIcon>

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
  const ringTone = entry.group === 'running' ? 'accent' : 'gray'
  const spinnerTone = entry.group === 'running' ? 'accent' : 'muted'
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

  const isDismiss = !isNil(entry.retry)
  const cancelLabel = isDismiss ? `Dismiss ${entry.title}` : `Cancel ${entry.title}`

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
            // eslint-disable-next-line @next/next/no-img-element -- the server sizes this thumb
            <img src={entry.thumbSrc} alt="" className="size-full object-cover" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-xs text-fg">{entry.title}</span>
          <span className="truncate text-xxs text-fg-3">{statusLine}</span>
        </span>
      </button>

      <span className="flex shrink-0 items-center gap-1 text-xxs text-fg-3 tabular-nums">
        <ProgressMark
          view={progress}
          size={16}
          label={entry.title}
          ringTone={ringTone}
          spinnerTone={spinnerTone}
        />
        {progress.kind === 'ring' && <span>{Math.round(progress.value)}%</span>}
      </span>

      {!isNil(entry.retry) && (
        <IconButton label={`Run again ${entry.title}`} size="sm" onClick={handleRetry}>
          <RotateCcw size={14} aria-hidden />
        </IconButton>
      )}

      {!isNil(entry.cancel) && (
        <IconButton label={cancelLabel} size="sm" onClick={handleCancel}>
          <X size={14} aria-hidden />
        </IconButton>
      )}
    </li>
  )
}
