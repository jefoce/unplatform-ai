import { isNil } from 'lodash-es'

import type { TimelineExportJob } from '@/features/shared/timeline-export-job'

import type { JobEntry } from './job-types'

/** A running export, or a finished one whose save dialog was closed. */
export function timelineEntry(job: TimelineExportJob): JobEntry {
  const { title, percent } = job

  const running: JobEntry = {
    id: 'timeline-export',
    category: 'video',
    line: 'video',
    group: 'running',
    title,
    statusText: 'Exporting',
    thumbSrc: null,
    progress: percent,
    phase: 'running',
    isActive: true,
    queuePosition: null,
    createdAt: '',
    finishedAt: null,
    target: null,
    cancel: { kind: 'timeline' },
    retry: null,
  }

  if (!isNil(percent)) {
    return running
  }

  return {
    ...running,
    group: 'waiting',
    statusText: 'Export ready, not saved yet',
    isActive: false,
    retry: { kind: 'timeline-save' },
  }
}
