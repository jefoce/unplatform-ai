'use client'

import './export/export-job'

import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { EditorProject } from '@/core/editor/types'

import { cancelExport, runExport, saveElsewhere, useExportRun } from './export/run-export'

/** Export of the open project, for the menu. */
export function useExport(project: EditorProject) {
  const { isRunning, percent, unsaved } = useExportRun(
    useShallow((state) => {
      return { isRunning: state.isRunning, percent: state.percent, unsaved: state.unsaved }
    }),
  )

  const handleStart = () => {
    void runExport(project)
  }

  const handleSaveElsewhere = () => {
    if (!isNil(unsaved)) {
      void saveElsewhere(unsaved)
    }
  }

  return {
    isRunning,
    percent,
    unsaved,
    handleStart,
    handleSaveElsewhere,
    handleCancel: cancelExport,
  }
}
