'use client'

import { isNil } from 'lodash-es'
import { Timer } from 'lucide-react'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { useNow } from '@/lib/use-now'

import { versionRunSource, videoTimeDisplay, type VideoTimeKind } from './details-time'
import { useVersionRun } from './use-version-run'

interface DetailsVideoTimeProps {
  record: GenerationRecord
  version: EditVersion | null
  isActive: boolean
}

/**
 * Hover text for the finished run time and the live run clock.
 */
function timeDisplayTitle(kind: VideoTimeKind): string {
  if (kind === 'done') {
    return 'Generation time'
  }

  return 'Generation time so far'
}

/**
 * Keeps the live run clock out of the details footer.
 */
export function DetailsVideoTime(props: DetailsVideoTimeProps) {
  const { record, version, isActive } = props
  const now = useNow(isActive)
  const run = useVersionRun(versionRunSource(record, version))
  const nowValue = isActive ? now : null

  const timeDisplay = videoTimeDisplay({
    record,
    version,
    now: nowValue,
    run,
  })

  if (isNil(timeDisplay)) {
    return null
  }

  return (
    <span
      data-video-time={timeDisplay.kind}
      className="inline-flex items-center gap-1 tabular-nums"
      title={timeDisplayTitle(timeDisplay.kind)}
    >
      {timeDisplay.kind === 'done' && <Timer size={12} aria-hidden />}
      {timeDisplay.text}
    </span>
  )
}
