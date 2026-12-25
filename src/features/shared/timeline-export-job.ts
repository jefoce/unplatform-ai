import { create } from 'zustand'

/** `percent` is null once the file is ready and only waits to be saved. */
export interface TimelineExportJob {
  title: string
  percent: number | null

  /** Stops the render, or forgets the finished file. */
  onCancel: () => void
  onSave: () => void
}

interface TimelineExportJobState {
  job: TimelineExportJob | null
}

/** Export of the timeline for the Jobs list, which is open on every tab. */
export const useTimelineExportJob = create<TimelineExportJobState>(() => {
  return { job: null }
})
