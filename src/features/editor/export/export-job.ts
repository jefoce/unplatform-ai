import { type TimelineExportJob, useTimelineExportJob } from '@/features/shared/timeline-export-job'

import { cancelExport, useExportRun } from './run-export'

function currentJob(): TimelineExportJob | null {
  const { isRunning, name, percent } = useExportRun.getState()

  if (!isRunning) {
    return null
  }

  return { title: name, percent, onCancel: cancelExport }
}

// The export outlives its menu and this tab, so nothing here stops listening.
useExportRun.subscribe(() => {
  useTimelineExportJob.setState({ job: currentJob() })
})
