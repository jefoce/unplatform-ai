import { isNil } from 'lodash-es'

import { type TimelineExportJob, useTimelineExportJob } from '@/features/shared/timeline-export-job'

import { cancelExport, saveExportedFile, useExportRun } from './run-export'

function handleSave(): void {
  const { lastFile } = useExportRun.getState()

  if (!isNil(lastFile)) {
    void saveExportedFile(lastFile)
  }
}

function handleForget(): void {
  useExportRun.setState({ lastFile: null })
}

function currentJob(): TimelineExportJob | null {
  const { isRunning, name, percent, lastFile } = useExportRun.getState()

  if (isRunning) {
    return { title: name, percent, onCancel: cancelExport, onSave: handleSave }
  }

  if (isNil(lastFile) || lastFile.isSaved) {
    return null
  }

  const title = `${lastFile.name}.${lastFile.ext}`

  return { title, percent: null, onCancel: handleForget, onSave: handleSave }
}

// The export outlives its menu and this tab, so nothing here stops listening.
useExportRun.subscribe(() => {
  useTimelineExportJob.setState({ job: currentJob() })
})
