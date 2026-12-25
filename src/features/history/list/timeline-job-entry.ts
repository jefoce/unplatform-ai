import type { TimelineExportJob } from '@/features/shared/timeline-export-job'

import type { JobEntry } from './job-types'

export function timelineEntry(job: TimelineExportJob): JobEntry {
  return {
    id: 'timeline-export',
    category: 'video',
    line: 'video',
    group: 'running',
    title: job.title,
    statusText: 'Exporting',
    thumbSrc: null,
    progress: job.percent,
    phase: 'running',
    isActive: true,
    queuePosition: null,
    createdAt: '',
    finishedAt: null,
    target: null,
    cancel: { kind: 'timeline' },
    retry: null,
  }
}
