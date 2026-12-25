'use client'

import './export/export-job'

import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { EditorProject } from '@/core/editor/types'

import { cancelExport, runExport, saveExportedFile, useExportRun } from './export/run-export'

/** Export of the open project, for the menu. */
export function useExport(project: EditorProject) {
  const { isRunning, percent, lastFile } = useExportRun(
    useShallow((state) => {
      return { isRunning: state.isRunning, percent: state.percent, lastFile: state.lastFile }
    }),
  )

  const handleStart = () => {
    void runExport(project)
  }

  const handleSaveAgain = () => {
    if (!isNil(lastFile)) {
      void saveExportedFile(lastFile)
    }
  }

  return { isRunning, percent, lastFile, handleStart, handleSaveAgain, handleCancel: cancelExport }
}
