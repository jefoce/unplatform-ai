'use client'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { runEntries, useToolRunStore } from './tool-run'
import type { ToolRunEntry } from './tool-run-types'

const NOOP = () => {}

export type ToolProgressHandler = (progress: number | null) => void

export interface ToolRunTracker {
  onComplete: (handler?: () => void) => Promise<ToolRecord>
}

/**
 * Resolves with the finished record once, after its version is selected.
 */
export function trackToolRun(id: string, onProgress?: ToolProgressHandler): ToolRunTracker {
  return {
    onComplete: (handler) => {
      return new Promise<ToolRecord>((resolve, reject) => {
        let isSettled = false
        let unsubscribe = NOOP

        const settle = (entry: ToolRunEntry): void => {
          if (isSettled) {
            return
          }

          if (!isNil(entry.error)) {
            isSettled = true
            unsubscribe()
            reject(entry.error)

            return
          }

          const { record } = entry

          if (isNil(record)) {
            return
          }

          onProgress?.(record.progress ?? null)

          if (!entry.isDone) {
            return
          }

          isSettled = true
          unsubscribe()
          handler?.()
          resolve(record)
        }

        unsubscribe = useToolRunStore.subscribe(
          (state) => {
            return state.version
          },
          () => {
            const entry = runEntries.get(id)

            if (!isNil(entry)) {
              settle(entry)
            }
          },
          { fireImmediately: true },
        )

        // fireImmediately can settle during subscribe, before the handle exists.
        if (isSettled) {
          unsubscribe()
        }
      })
    },
  }
}
