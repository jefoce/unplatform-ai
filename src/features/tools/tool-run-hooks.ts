'use client'

import { isEqual, isNil } from 'lodash-es'
import { useStoreWithEqualityFn } from 'zustand/traditional'

import type { ToolKind } from '@/core/tools/tool-kind'
import type { ViewedVersion } from '@/features/shared/history-version-store'

import { useToolRunStore } from './tool-run'
import {
  activeToolRunFor,
  activeToolRunsFor,
  latestToolRunOfKind,
  selectedToolRunFor,
  toolRunById,
} from './tool-run-status'
import type { ToolRunView } from './tool-run-types'

/**
 * Re-renders when this run's view changes, including progress and failure.
 */
export function useToolRunById(id: string): ToolRunView | undefined {
  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      return toolRunById(id)
    },
    isEqual,
  )
}

/**
 * Active, waiting, failed and no-faces runs for one record.
 * Other records' updates keep the previous snapshot and skip the render.
 */
export function useActiveToolRunsFor(recordId: string): ToolRunView[] {
  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      return activeToolRunsFor(recordId)
    },
    isEqual,
  )
}

/**
 * First run still in progress for one record, skipping unrelated updates.
 */
export function useActiveToolRunFor(recordId: string): ToolRunView | undefined {
  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      return activeToolRunFor(recordId)
    },
    isEqual,
  )
}

/**
 * Selected active run for one record, skipping unrelated updates.
 */
export function useSelectedToolRunFor(
  recordId: string,
  viewed: ViewedVersion | null,
): ToolRunView | undefined {
  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      return selectedToolRunFor(recordId, viewed)
    },
    isEqual,
  )
}

interface UseLatestToolRunOfKindParams {
  recordId: string | null
  toolKind: ToolKind | null
}

/**
 * Latest run for one record and tool kind, skipping other run updates.
 */
export function useLatestToolRunOfKind(params: UseLatestToolRunOfKindParams): ToolRunView | null {
  const { recordId, toolKind } = params

  return useStoreWithEqualityFn(
    useToolRunStore,
    () => {
      if (isNil(recordId) || isNil(toolKind)) {
        return null
      }

      return latestToolRunOfKind({ recordId, toolKind })
    },
    isEqual,
  )
}
