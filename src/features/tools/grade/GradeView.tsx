'use client'

import { isNil } from 'lodash-es'

import type { StageBackdrop } from '@/ui/MediaStage'

import { useGradeEditorStore } from './grade-editor-store'
import { GradeSession } from './GradeSession'

interface GradeViewProps {
  backdrop: StageBackdrop
}

/**
 * Contents of a viewer in Grade mode: the picture, and the sliders where details were.
 */
export function GradeView(props: GradeViewProps) {
  const request = useGradeEditorStore((state) => {
    return state.request
  })

  const sessionId = useGradeEditorStore((state) => {
    return state.sessionId
  })

  if (isNil(request)) {
    return null
  }

  return (
    <GradeSession
      key={sessionId}
      request={request}
      sessionId={sessionId}
      backdrop={props.backdrop}
    />
  )
}
