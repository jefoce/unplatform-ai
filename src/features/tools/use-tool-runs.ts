'use client'

import { useSWRConfig } from 'swr'

import type { BlurBackgroundRequest } from '@/core/tools/blur-background'
import type { RestoreRequest } from '@/core/tools/restore'
import type { SmoothMotionRequest } from '@/core/tools/smooth-motion'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'
import { BLUR_BACKGROUND_ROUTE, RESTORE_ROUTE, SMOOTH_MOTION_ROUTE } from '@/lib/api/tools'
import { apiPost } from '@/lib/fetcher'

import { useToolVersionRun } from './use-tool-version-run'

interface VersionResult {
  versionId: string | null
}

interface BlurVersionResult {
  versionId: string
}

interface UseToolRunsParams {
  recordId: string
  versionId: string | null
  strength: number
}

/**
 * Restore, Blur background and Smooth motion runners plus their refresh hook.
 */
export function useToolRuns(params: UseToolRunsParams) {
  const { recordId, versionId, strength } = params
  const { mutate } = useSWRConfig()
  const restoreRun = useToolVersionRun({ recordId })
  const blurRun = useToolVersionRun({ recordId })
  const smoothRun = useToolVersionRun({ recordId })

  const handleRestoreRun = (kind: 'faces' | 'denoise' | 'colorize') => {
    void restoreRun.run(async () => {
      const result = await apiPost<VersionResult>(RESTORE_ROUTE, {
        recordId,
        fromVersionId: versionId ?? undefined,
        kind,
      } satisfies RestoreRequest)

      return result.versionId
    })
  }

  const handleBlurRun = () => {
    void blurRun.run(async () => {
      const result = await apiPost<BlurVersionResult>(BLUR_BACKGROUND_ROUTE, {
        recordId,
        fromVersionId: versionId ?? undefined,
        strength,
      } satisfies BlurBackgroundRequest)

      return result.versionId
    })
  }

  const handleSmoothRun = (mode: '2x' | '4x' | 'slow') => {
    void smoothRun.run(async () => {
      const result = await apiPost<BlurVersionResult>(SMOOTH_MOTION_ROUTE, {
        recordId,
        fromVersionId: versionId ?? undefined,
        mode,
      } satisfies SmoothMotionRequest)

      return result.versionId
    })
  }

  const handleRestoreModelDownloaded = () => {
    void mutate(BUILTIN_MODELS_KEY)
  }

  return {
    isRestoreRunning: restoreRun.isRunning,
    isBlurRunning: blurRun.isRunning,
    isSmoothRunning: smoothRun.isRunning,
    handleRestoreRun,
    handleBlurRun,
    handleSmoothRun,
    handleRestoreModelDownloaded,
  }
}
