'use client'

import { isNil } from 'lodash-es'

import type { ScenePurpose } from '@/features/shared/scene-builder-store'
import { Button } from '@/ui/Button'

import { useIsStill, useSceneStore } from './scene-store'
import { SceneSummary } from './SceneSummary'
import { SoundButton } from './SoundButton'
import { useVoiceWork } from './voice-work'

interface SceneFooterProps {
  isReady: boolean
  isRendering: boolean

  /** Frames drawn so far. */
  done: number
  purpose: ScenePurpose
  onCancel: () => void
  onFrame: () => void
  onMain: () => void
  onCopy: () => void
}

type SceneResult = 'save' | 'picture' | 'frame' | 'clip'

const RESULT_LABELS = {
  save: 'Save',
  picture: 'Use picture',
  frame: 'Use this frame',
  clip: 'Use clip',
} satisfies Record<SceneResult, string>

/** An image takes one picture, so from there an animated scene gives the frame shown. */
function resultOf(purpose: ScenePurpose, isStill: boolean): SceneResult {
  if (purpose === 'library') {
    return 'save'
  }

  if (isStill) {
    return 'picture'
  }

  if (purpose === 'image') {
    return 'frame'
  }

  return 'clip'
}

/** What comes out on the left, actions on the right, in the order of the mask editor. */
export function SceneFooter(props: SceneFooterProps) {
  const { isReady, isRendering, done, purpose } = props
  const isStill = useIsStill()

  const isSaved = useSceneStore((state) => {
    return !isNil(state.sceneId)
  })

  const isVoiceReady = useVoiceWork((state) => {
    return state.pending === 0
  })

  const canSave = isReady && isVoiceReady
  const isIdle = canSave && !isRendering
  const result = resultOf(purpose, isStill)
  const isFrame = result === 'frame'
  const onMain = isFrame ? props.onFrame : props.onMain

  return (
    <div data-scene-actions className="flex shrink-0 items-center gap-3 px-1">
      <SceneSummary isRendering={isRendering} done={done} />
      <div className="flex shrink-0 items-center gap-2">
        <SoundButton isDisabled={isRendering} />
        <Button variant="soft" size="footer" onClick={props.onCancel}>
          Cancel
        </Button>
        {isSaved && (
          <Button variant="soft" size="footer" disabled={!isIdle} onClick={props.onCopy}>
            Save as new
          </Button>
        )}
        {result === 'clip' && (
          <Button variant="soft" size="footer" disabled={!isIdle} onClick={props.onFrame}>
            Use this frame
          </Button>
        )}
        <Button
          variant="primary"
          size="footer"
          loading={isRendering}
          disabled={!canSave}
          onClick={onMain}
        >
          {RESULT_LABELS[result]}
        </Button>
      </div>
    </div>
  )
}
