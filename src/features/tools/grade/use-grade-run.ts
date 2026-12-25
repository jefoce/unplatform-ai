'use client'

import { isNil } from 'lodash-es'

import type { Grade } from '@/core/grade/grade'
import { isRecordSource, toolSourceForCreate } from '@/core/schemas/tool-record'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { startToolRun } from '../tool-run'
import { closeGradeEditor } from './grade-editor-store'
import type { GradeTarget } from './use-grade-target'

interface GradeRun {
  isStarting: boolean
  onApply: () => void
}

/**
 * Starts the full render and closes the editor. A History item gets a new version, an
 * upload its first card.
 */
export function useGradeRun(target: GradeTarget | null, grade: Grade): GradeRun {
  const action = useAsyncAction(async () => {
    if (isNil(target)) {
      return
    }

    const { source, versionId, isVideo } = target
    const role = isVideo ? 'grade_video' : 'grade'
    const isRecord = isRecordSource(source)
    const destination = isRecord ? 'version' : 'new-item'

    // A refused clip keeps the editor and its sliders.
    try {
      await startToolRun({
        role,
        engine: 'builtin',
        source: toolSourceForCreate(source),
        fromVersionId: versionId,
        inputs: { strength: grade.strength },
        grade,
        origin: { kind: 'tool', tool: 'grade', options: {} },
        destination,
      })

      closeGradeEditor()
    } catch (error) {
      toastError(error)
    }
  })

  return {
    isStarting: action.isRunning,
    onApply: () => {
      void action.run()
    },
  }
}
