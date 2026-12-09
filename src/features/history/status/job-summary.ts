'use client'

import { useEffect, useRef } from 'react'
import { countBy, isNil } from 'lodash-es'
import { z } from 'zod'

import { ACTIVE_GENERATIONS_WRITE_MS } from '@/core/constants'
import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { isGenerationActiveStatus } from '@/core/types'
import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

const ACTIVE_KEY = STORAGE_KEYS.activeGenerations
const ACTIVE_IDS_VALUE = z.array(z.string())
const SUMMARY_STATUSES: JobStatus[] = ['completed', 'expired', 'failed']

export function readActiveIds(): string[] {
  return readLocal(ACTIVE_KEY, ACTIVE_IDS_VALUE).value ?? []
}

function writeActiveIds(ids: string[]): void {
  writeLocal(ACTIVE_KEY, ids)
}

/**
 * Ids still running or downloading, saved for the next start.
 */
export function activeIdsOf(records: GenerationRecord[], imageRecords: ImageRecord[]): string[] {
  const activeVideos = records.filter((record) => {
    return isGenerationActiveStatus(record.status) || !isNil(record.download)
  })

  return [
    ...activeVideos.map((record) => {
      return record.id
    }),
    ...imageRecords.filter(isImageActive).map((record) => {
      return record.id
    }),
  ]
}

/**
 * Records that were active before the restart and are now done.
 */
export function summaryChanges(
  records: GenerationRecord[],
  activeIds: readonly string[],
): GenerationRecord[] {
  const storedIds = new Set(activeIds)

  return records.filter((record) => {
    return storedIds.has(record.id) && SUMMARY_STATUSES.includes(record.status)
  })
}

/**
 * Persists the active ids every minute and when the window goes away.
 */
export function useActiveIdsPersistence(activeIds: string[]): void {
  const latest = useRef(activeIds)

  useEffect(() => {
    latest.current = activeIds
  }, [activeIds])

  useEffect(() => {
    const save = () => {
      writeActiveIds(latest.current)
    }

    const timer = window.setInterval(save, ACTIVE_GENERATIONS_WRITE_MS)

    window.addEventListener('pagehide', save)
    window.addEventListener('beforeunload', save)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('beforeunload', save)
    }
  }, [])
}

function pluralVideos(count: number): string {
  const word = count === 1 ? 'video' : 'videos'

  return `${count} ${word}`
}

function readyText(count: number): string | null {
  if (count === 0) {
    return null
  }

  const verb = count === 1 ? 'is' : 'are'

  return `${pluralVideos(count)} finished while the app was closed and ${verb} ready.`
}

function downloadingText(count: number): string | null {
  if (count === 0) {
    return null
  }

  const verb = count === 1 ? 'is' : 'are'

  return `${pluralVideos(count)} finished while the app was closed and ${verb} downloading.`
}

function expiredText(count: number): string | null {
  if (count === 0) {
    return null
  }

  const pronoun = count === 1 ? 'it' : 'they'

  return `${pluralVideos(count)} expired before ${pronoun} could be downloaded.`
}

function failedText(count: number): string | null {
  if (count === 0) {
    return null
  }

  return `${pluralVideos(count)} failed while the app was closed.`
}

export function summaryText(records: GenerationRecord[]): string {
  const counts = countBy(records, 'status')

  const completed = records.filter((record) => {
    return record.status === 'completed'
  })

  const downloadings = completed.filter((record) => {
    return !isNil(record.download)
  }).length

  return [
    readyText(completed.length - downloadings),
    downloadingText(downloadings),
    expiredText(counts.expired ?? 0),
    failedText(counts.failed ?? 0),
  ]
    .filter((part) => {
      return !isNil(part)
    })
    .join(' ')
}
