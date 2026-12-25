'use client'

import { useEffect } from 'react'
import { isEmpty, isEqual, isNil } from 'lodash-es'

import { keyedFace } from '@/core/scene/character-body'
import { EXPRESSION_PRESETS } from '@/core/scene/expression-presets'
import { FACE_CONTROLS, STRETCH_CONTROLS } from '@/core/scene/face-controls'
import { musclePart, softPart } from '@/core/scene/face-stretches'
import { PERFORMANCES } from '@/core/scene/performances'
import { Button } from '@/ui/Button'

import { useStageEditor } from './editor-context'
import { ExpressionTile } from './ExpressionTile'
import { resetStretch } from './face-actions'
import { FaceMirrorField } from './FaceMirrorField'
import { FaceMotionFields } from './FaceMotionFields'
import { FaceSliders } from './FaceSliders'
import { LookAtField } from './LookAtField'
import { NeedsMannequin } from './NeedsMannequin'
import { PanelSection } from './PanelSection'
import { PerformanceTiles } from './PerformanceTiles'
import { useIsStill, useSceneStore, useSelectedCharacter } from './scene-store'
import { saveExpression, useUserLibrary } from './user-library-store'
import { VoiceFields } from './VoiceFields'

/** Live motion, ready expressions, then every muscle as a slider. */
export function FacePanel() {
  const editor = useStageEditor()
  const object = useSelectedCharacter()
  const id = object?.id
  const isStill = useIsStill()

  const at = useSceneStore((state) => {
    return state.at
  })

  const clipSeconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  const saved = useUserLibrary((state) => {
    return state.expressions
  })

  // A face is too small to edit from the camera, so the view moves in front of it.
  useEffect(() => {
    if (!isNil(id)) {
      editor?.focusFace(id)
    }
  }, [editor, id])

  if (isNil(object?.body)) {
    return <NeedsMannequin />
  }

  const { body } = object
  const weights = keyedFace(body, { at, clipSeconds })
  const muscles = musclePart(weights)

  const isStretched = !isEmpty(softPart(weights))

  const handleSave = () => {
    saveExpression(weights)
  }

  return (
    <>
      <LookAtField person={object} />
      <FaceMirrorField softness={body.softness} />
      {!isStill && <VoiceFields object={object} clipSeconds={clipSeconds} />}
      {!isStill && <PerformanceTiles title="Acting" performances={PERFORMANCES} />}
      {!isStill && <FaceMotionFields body={body} />}
      {!isEmpty(saved) && (
        <PanelSection title="Your expressions">
          {saved.map((preset) => {
            return <ExpressionTile key={preset.id} preset={preset} isActive={false} isSaved />
          })}
        </PanelSection>
      )}
      <PanelSection
        title="Expressions"
        action={
          <Button size="sm" variant="ghost" onClick={handleSave}>
            Save expression
          </Button>
        }
      >
        {EXPRESSION_PRESETS.map((preset) => {
          return (
            <ExpressionTile
              key={preset.id}
              preset={preset}
              isActive={isEqual(preset.weights, muscles)}
              isSaved={false}
            />
          )
        })}
      </PanelSection>
      <FaceSliders groups={FACE_CONTROLS} weights={weights} />
      <FaceSliders
        groups={STRETCH_CONTROLS}
        weights={weights}
        action={
          isStretched && (
            <Button size="sm" variant="ghost" onClick={resetStretch}>
              Reset stretch
            </Button>
          )
        }
      />
    </>
  )
}
