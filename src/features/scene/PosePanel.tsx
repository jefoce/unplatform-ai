'use client'

import { isEmpty, isEqual, isNil } from 'lodash-es'
import { FlipHorizontal2, RotateCcw } from 'lucide-react'

import { mirrorPose } from '@/core/scene/body-pose'
import { keyedPose } from '@/core/scene/pose-bridge'
import { POSE_GROUPS, posePreset } from '@/core/scene/pose-presets'
import { Button } from '@/ui/Button'

import { HandFields } from './HandFields'
import { MotionTiles } from './MotionTiles'
import { NeedsMannequin } from './NeedsMannequin'
import { PanelSection } from './PanelSection'
import { PoseMotionFields } from './PoseMotionFields'
import { PoseTile } from './PoseTile'
import { poseSelected } from './scene-actions'
import { useIsStill, useSelectedCharacter } from './scene-store'
import { useClipTime } from './use-keyed-pose'
import { savePose, useUserLibrary } from './user-library-store'

function handleReset(): void {
  poseSelected(posePreset('stand').pose)
}

/** Ready poses and motions. Everything they set can then be bent by hand. */
export function PosePanel() {
  const body = useSelectedCharacter()?.body
  const isStill = useIsStill()

  const clipTime = useClipTime()

  const saved = useUserLibrary((state) => {
    return state.poses
  })

  if (isNil(body)) {
    return <NeedsMannequin />
  }

  const pose = keyedPose(body, clipTime)

  const handleMirror = () => {
    poseSelected(mirrorPose(pose))
  }

  const handleSave = () => {
    savePose(pose)
  }

  return (
    <>
      <div className="flex items-center gap-1 border-b border-line p-3">
        <Button size="sm" variant="soft" onClick={handleMirror}>
          <FlipHorizontal2 size={14} aria-hidden />
          Mirror
        </Button>
        <Button size="sm" variant="soft" onClick={handleReset}>
          <RotateCcw size={14} aria-hidden />
          Reset
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={handleSave}>
          Save pose
        </Button>
      </div>
      {!isStill && <PoseMotionFields body={body} />}
      <HandFields pose={pose} />
      {!isEmpty(saved) && (
        <PanelSection title="Your poses">
          {saved.map((preset) => {
            return <PoseTile key={preset.id} preset={preset} isActive={false} isSaved />
          })}
        </PanelSection>
      )}
      {!isStill && <MotionTiles />}
      {POSE_GROUPS.map((group) => {
        return (
          <PanelSection key={group.id} title={group.title}>
            {group.presets.map((preset) => {
              return (
                <PoseTile
                  key={preset.id}
                  preset={preset}
                  isActive={isEqual(preset.pose, pose)}
                  isSaved={false}
                />
              )
            })}
          </PanelSection>
        )
      })}
    </>
  )
}
