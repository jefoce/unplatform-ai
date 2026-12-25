import { create } from 'zustand'

export interface TimelineExportJob {
  title: string

  /** 0 to 100. */
  percent: number
  onCancel: () => void
}

interface TimelineExportJobState {
  job: TimelineExportJob | null
}

/** Running export of the timeline for the Jobs list, which is open on every tab. */
export const useTimelineExportJob = create<TimelineExportJobState>(() => {
  return { job: null }
})
