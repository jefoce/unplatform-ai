'use client'

import { useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { HISTORY_POLL_MS } from '@/core/constants'
import type { AttachedTo } from '@/core/schemas/attached-to'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { refreshCredits } from '@/lib/api/credits'
import { getEditStack } from '@/lib/api/edits'
import { getImage } from '@/lib/api/images'
import { editStackKey } from '@/lib/api/swr-keys'
import { ApiError } from '@/lib/fetcher'
import { refreshImages } from '@/lib/image-feed-refresh'
import { openRecordAtVersion } from '@/lib/open-record-at-version'

import { type MaskRun, type MaskRunFailParams, useMaskRunStore } from './mask-runs'

interface MaskVersionTarget {
  versionId: string | null
  error: string | null
}

/**
 * Version the finished run wrote into the source stack.
 * Falls back to the source version when the stack has no matching entry.
 */
async function maskVersionIdOf(run: MaskRun): Promise<MaskVersionTarget> {
  const stack = await getEditStack(run.attachedTo.recordId).catch(() => {
    return null
  })

  const version = stack?.versions.find((entry) => {
    return entry.generationId === run.id && entry.hidden !== true
  })

  if (!isNil(stack)) {
    // Seed the details cache, so the toast opens on the version it names.
    await mutate(editStackKey(run.attachedTo.recordId), stack, { revalidate: false })
  }

  if (isNil(version)) {
    return { versionId: run.attachedTo.versionId, error: null }
  }

  if (version.status !== 'completed') {
    return { versionId: null, error: version.error ?? null }
  }

  return { versionId: version.id, error: null }
}

function openMaskVersion(attached: AttachedTo, versionId: string): void {
  setWorkspaceTab('image')

  openRecordAtVersion({
    recordId: attached.recordId,
    versionId,
    kind: 'image',
  })
}

interface CheckMaskRunParams {
  run: MaskRun
  remove: (id: string) => void
  fail: (params: MaskRunFailParams) => void
}

interface LoadedRun {
  shouldKeep: boolean
  record: ImageRecord | null
}

/**
 * Reads one run. A deleted run is a cancelled one and keeps polling.
 */
async function loadRun(id: string): Promise<LoadedRun> {
  try {
    return { shouldKeep: true, record: await getImage(id) }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { shouldKeep: true, record: null }
    }

    return { shouldKeep: false, record: null }
  }
}

function announceReady(attached: AttachedTo, versionId: string): void {
  toast.success('Mask edit ready', {
    action: {
      label: 'Open',
      onClick: () => {
        openMaskVersion(attached, versionId)
      },
    },
  })
}

/**
 * Reads one run, drops a deleted one and toasts a finished one.
 */
async function checkMaskRun(params: CheckMaskRunParams): Promise<void> {
  const { run, remove, fail } = params

  if (run.isFailed) {
    return
  }

  const loaded = await loadRun(run.id)

  if (!loaded.shouldKeep) {
    return
  }

  const { record } = loaded

  if (isNil(record)) {
    remove(run.id)

    return
  }

  if (isImageActive(record)) {
    return
  }

  if (record.status !== 'completed' && record.status !== 'partial') {
    fail({ id: run.id, error: record.error ?? null })
    await refreshImages()

    return
  }

  const version = await maskVersionIdOf(run)

  if (isNil(version.versionId)) {
    fail({ id: run.id, error: version.error })
    await refreshImages()

    return
  }

  remove(run.id)
  announceReady(run.attachedTo, version.versionId)
  void refreshCredits(true)
  await refreshImages()
}

/**
 * Polls the mask runs started in this session and toasts the ready ones.
 */
export function useMaskRunWatch(): void {
  const runs = useMaskRunStore((state) => {
    return state.runs
  })

  const remove = useMaskRunStore((state) => {
    return state.remove
  })

  const fail = useMaskRunStore((state) => {
    return state.fail
  })

  useEffect(() => {
    if (isEmpty(runs)) {
      return
    }

    const check = async (): Promise<void> => {
      for (const run of runs) {
        await checkMaskRun({ run, remove, fail })
      }
    }

    void check()

    const timer = setInterval(() => {
      void check()
    }, HISTORY_POLL_MS)

    return () => {
      clearInterval(timer)
    }
  }, [runs, remove, fail])
}
