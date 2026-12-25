'use client'

import { BODY_MOTIONS, type BodyMotion } from '@/core/scene/body-motions'
import { applyMotion } from '@/core/scene/motion-keys'
import { STANDING } from '@/core/scene/pose-builder'
import { clearTrack } from '@/core/scene/scene-edits'
import { Button } from '@/ui/Button'

import { PanelSection } from './PanelSection'
import { editBody } from './scene-actions'
import { editObject, useSceneStore, useSelectedCharacter } from './scene-store'
import { SceneTile } from './SceneTile'

function startMotion(motion: BodyMotion): void {
  const { at, document } = useSceneStore.getState()

  editBody((body) => {
    return applyMotion({ body, motion, at, clipSeconds: document.format.seconds })
  })

  useSceneStore.setState({ isPlaying: true, joint: null })
}

/** Ready movement. It starts at the playhead and becomes keys the user can change. */
export function MotionTiles() {
  const object = useSelectedCharacter()
  const isMoving = (object?.body?.poseKeys.length ?? 0) > 1

  const handleStop = () => {
    const { at, document } = useSceneStore.getState()
    const clipSeconds = document.format.seconds

    if (object) {
      editObject(object.id, (current) => {
        return clearTrack(current, { track: 'pose', at, clipSeconds })
      })
    }
  }

  return (
    <PanelSection
      title="Motions"
      action={
        isMoving && (
          <Button size="sm" variant="ghost" onClick={handleStop}>
            Hold this pose
          </Button>
        )
      }
    >
      {BODY_MOTIONS.map((motion) => {
        const pose = motion.steps[motion.coverStep]?.[1] ?? STANDING

        const handlePick = () => {
          startMotion(motion)
        }

        return (
          <SceneTile
            key={motion.id}
            title={motion.title}
            pictureId={`motion:${motion.id}`}
            source={{ kind: 'pose', pose }}
            onPick={handlePick}
          />
        )
      })}
    </PanelSection>
  )
}
