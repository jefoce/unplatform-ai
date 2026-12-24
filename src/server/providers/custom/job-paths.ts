import 'server-only'

import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'

export const IMAGE_JOBS_PATH = '/api/v1/images/jobs'

export const VIDEO_JOBS_PATH = '/api/v1/videos'

export function imageJobPath(jobId: string, suffix = ''): string {
  return `${IMAGE_JOBS_PATH}/${encodeURIComponent(jobId)}${suffix}`
}

export function videoJobPath(jobId: string, suffix = ''): string {
  return `${VIDEO_JOBS_PATH}/${encodeURIComponent(jobId)}${suffix}`
}

export interface ToolJobPaths {
  submit: string
  read: (jobId: string) => string
  cancel: (jobId: string) => string
}

/**
 * Tools have no routes of their own. They run as image or video jobs.
 */
export function toolJobPaths(role: ToolRole): ToolJobPaths {
  const isVideo = isVideoToolRole(role)
  const submit = isVideo ? VIDEO_JOBS_PATH : IMAGE_JOBS_PATH
  const jobPath = isVideo ? videoJobPath : imageJobPath

  return {
    submit,
    read: (jobId) => {
      return jobPath(jobId)
    },
    cancel: (jobId) => {
      return jobPath(jobId, '/cancel')
    },
  }
}
