'use client'

import { isEmpty, some } from 'lodash-es'
import { AudioLines, RotateCcw } from 'lucide-react'

import { type EditorClip, type EditorProject, MAX_GAIN } from '@/core/editor/types'
import { changeVolume, duckClip, toggleVolumePoint, volumeAt } from '@/core/editor/volume-edits'
import { Chip } from '@/ui/Chip'

import { changeSelected, editSelected } from '../editor-commands'
import { useEditorStore } from '../editor-store'
import { useClipFrame } from '../use-playhead-frame'
import { gainPercent } from './format-value'
import { PanelSection } from './PanelSection'
import { SoundActions } from './SoundActions'
import { ValueSlider } from './ValueSlider'

interface SoundSectionProps {
  project: EditorProject
  clip: EditorClip
}

function handleClear(): void {
  editSelected((clip) => {
    return { ...clip, volumePoints: [] }
  })
}

/** Volume, points and ducking. The points themselves move on the timeline. */
export function SoundSection(props: SoundSectionProps) {
  const { project, clip } = props
  const frame = useClipFrame(clip, project.fps)
  const hasPoints = !isEmpty(clip.volumePoints)

  // Lowering a clip under the others needs sound on another audio track.
  const canDuck = project.clips.some((other) => {
    return other.kind === 'audio' && other.trackId !== clip.trackId
  })

  const handleVolume = (volume: number) => {
    changeSelected((current) => {
      return changeVolume(current, { frame, volume })
    })
  }

  const handleToggle = () => {
    editSelected((current) => {
      return toggleVolumePoint(current, frame)
    })
  }

  const point = {
    isAnimated: hasPoints,
    isHere: some(clip.volumePoints, { frame }),
    onToggle: handleToggle,
  }

  const handleDuck = () => {
    useEditorStore.getState().edit((current) => {
      return duckClip(current, clip.id)
    })
  }

  return (
    <PanelSection title="Sound">
      <ValueSlider
        label="Volume"
        value={volumeAt(clip, frame)}
        min={0}
        max={MAX_GAIN}
        step={0.01}
        resetTo={1}
        format={gainPercent}
        point={point}
        onChange={handleVolume}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        {canDuck && (
          <Chip onClick={handleDuck}>
            <AudioLines size={12} aria-hidden />
            Lower under other audio
          </Chip>
        )}
        {hasPoints && (
          <Chip onClick={handleClear}>
            <RotateCcw size={12} aria-hidden />
            Clear points
          </Chip>
        )}
      </div>
      <SoundActions clip={clip} />
      <p className="text-xxs text-fg-3">
        Double-click the line on the clip to add a point, or a point to remove it
      </p>
    </PanelSection>
  )
}
