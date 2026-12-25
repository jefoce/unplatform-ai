'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { SoundTarget } from '@/core/sound-mix/api'
import type { ProgressRequest } from '@/lib/api/progress-job'
import { toastError } from '@/lib/notify'

import { beginSoundRun, endSoundRun, reportSoundRun } from './sound-run-store'

/** One name per file on screen. */
export function soundTargetKey(target: SoundTarget): string {
  return `${target.recordId}:${target.versionId ?? ''}`
}

interface SoundJobParams<T> {
  target: SoundTarget

  /** What the progress line says. */
  label: string
  failText: string
  run: (request: ProgressRequest) => Promise<T>
}

/** Runs one job and shows its progress. Null when it failed, was cancelled or could not start. */
export async function runSoundJob<T>(params: SoundJobParams<T>): Promise<T | null> {
  const { target, label, failText, run } = params
  const controller = beginSoundRun(soundTargetKey(target), label)

  if (isNil(controller)) {
    toast.info('Another sound is being prepared')

    return null
  }

  const { signal } = controller

  try {
    return await run({ signal, onProgress: reportSoundRun })
  } catch (error) {
    if (!signal.aborted) {
      toastError(error, failText)
    }

    return null
  } finally {
    endSoundRun()
  }
}
