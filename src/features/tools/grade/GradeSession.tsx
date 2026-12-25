'use client'

import { isNil } from 'lodash-es'

import { ViewerStage } from '@/features/preview/ViewerStage'
import { Button } from '@/ui/Button'
import type { StageBackdrop } from '@/ui/MediaStage'
import { Spinner } from '@/ui/Spinner'

import { closeGradeEditor, type GradeEditorRequest } from './grade-editor-store'
import { GradeEditor } from './GradeEditor'
import { useGradeTarget } from './use-grade-target'

interface GradeSessionProps {
  request: GradeEditorRequest
  sessionId: number
  backdrop: StageBackdrop
}

/**
 * Finds the version to grade, then shows the editor on it.
 */
export function GradeSession(props: GradeSessionProps) {
  const { request, sessionId, backdrop } = props
  const { target, error } = useGradeTarget(request, sessionId)

  if (!isNil(target)) {
    return <GradeEditor target={target} backdrop={backdrop} />
  }

  return (
    <div className="flex size-full min-h-0">
      <ViewerStage backdrop={backdrop}>
        {isNil(error) && <Spinner size={20} />}
        {!isNil(error) && (
          <div className="flex flex-col items-center gap-3 text-sm text-fg-2">
            <p>{error.message}</p>
            <Button onClick={closeGradeEditor}>Back</Button>
          </div>
        )}
      </ViewerStage>
    </div>
  )
}
