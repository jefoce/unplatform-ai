'use client'

import { useEffect, useMemo, useRef } from 'react'
import { isNil } from 'lodash-es'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import { filmFrame } from '@/core/grade/film-time'
import { stillGrade } from '@/core/grade/grade'
import { useBoolean } from '@/lib/use-boolean'
import { confirmAction } from '@/ui/confirm'
import type { StageBackdrop } from '@/ui/MediaStage'

import { closeGradeEditor, useGradeEditorStore } from './grade-editor-store'
import { GradePanel } from './GradePanel'
import { GradeStage } from './GradeStage'
import { useCompareKey } from './use-compare-key'
import { useGradeDraft } from './use-grade-draft'
import { useGradePreview } from './use-grade-preview'
import { useGradeRun } from './use-grade-run'
import { useGradeSource } from './use-grade-source'
import type { GradeTarget } from './use-grade-target'

interface GradeEditorProps {
  target: GradeTarget
  backdrop: StageBackdrop
}

async function confirmDiscard(): Promise<void> {
  const isConfirmed = await confirmAction({
    title: 'Discard this grade?',
    message: 'Your changes are not applied yet.',
    confirmLabel: 'Discard',
    cancelLabel: 'Keep editing',
    tone: 'danger',
  })

  if (isConfirmed) {
    closeGradeEditor()
  }
}

/**
 * Same layout as the item viewer: the picture on the left, and looks and sliders in the
 * place of the details. Only Apply leaves a trace.
 */
export function GradeEditor(props: GradeEditorProps) {
  const { target, backdrop } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const draft = useGradeDraft(target.grade, !target.isVideo)
  const frame = useGradeSource(videoRef)
  const held = useBoolean(false)
  const isKeyHeld = useCompareKey()
  const isComparing = held.value || isKeyHeld
  const run = useGradeRun(target, draft.grade)
  const { isChanged } = draft

  const shownGrade = useMemo(() => {
    if (target.isVideo) {
      return draft.grade
    }

    return stillGrade(draft.grade)
  }, [target.isVideo, draft.grade])

  const preview = useGradePreview({
    canvasRef,
    pictures: frame.pictures,
    grade: shownGrade,
    frame: filmFrame(frame.time),
  })

  useEffect(() => {
    useGradeEditorStore.getState().setCancel(() => {
      if (isChanged) {
        void confirmDiscard()

        return
      }

      closeGradeEditor()
    })
  }, [isChanged])

  return (
    <div data-grade-editor className="flex h-full min-h-0 flex-col gap-3 compact:flex-row">
      <div className="flex min-h-[40vh] min-w-0 flex-1 compact:min-h-0">
        <GradeStage
          target={target}
          backdrop={backdrop}
          frame={frame}
          canvasRef={canvasRef}
          videoRef={videoRef}
          isPainted={preview.isPainted}
          isComparing={isComparing}
        />
      </div>
      <div
        className="min-h-0 w-88 shrink-0 overflow-hidden max-compact:w-full max-compact:flex-1"
        style={{ minWidth: DETAILS_MIN_WIDTH }}
      >
        <GradePanel
          draft={draft}
          preview={preview}
          isRegrade={target.isRegrade}
          isComparing={isComparing}
          isReady={!isNil(frame.pictures) && isNil(frame.error)}
          isStarting={run.isStarting}
          onApply={run.onApply}
          onCompareStart={held.on}
          onCompareEnd={held.off}
        />
      </div>
    </div>
  )
}
