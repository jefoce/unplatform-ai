'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Pause, Play } from 'lucide-react'

import { cameraTrack } from '@/core/scene/camera-edits'
import { keyAt, type Timed } from '@/core/scene/key-track'
import type { SceneDocument } from '@/core/scene/scene-document'
import { trackKeys } from '@/core/scene/scene-edits'
import type { SceneObject } from '@/core/scene/scene-object'
import { Button } from '@/ui/Button'
import { Slider } from '@/ui/Slider'
import { Tooltip } from '@/ui/Tooltip'

import { toggleKeyHere } from './scene-actions'
import { type SceneTrack, useSceneStore, useSelectedObject } from './scene-store'
import { TimelineLanes } from './TimelineLanes'
import { ToolButton } from './ToolButton'
import { togglePlay } from './use-scene-keys'

const STEPS = 200

const KEY_LABELS = {
  move: 'position',
  pose: 'pose',
  face: 'face',
  camera: 'camera',
} satisfies Record<SceneTrack, string>

function handleSeek(value: number): void {
  useSceneStore.setState({ at: value / STEPS, isPlaying: false })
}

interface OpenTrack {
  track: SceneTrack
  object: SceneObject | undefined
}

function keysOf(document: SceneDocument, open: OpenTrack): readonly Timed[] {
  const { track, object } = open

  if (track === 'camera') {
    return cameraTrack(document)
  }

  if (isNil(object)) {
    return []
  }

  return trackKeys(object, track)
}

/** Playhead over the lanes of the selected object. A mannequin has a pose and a face lane too. */
export function SceneTimeline() {
  const object = useSelectedObject()

  const at = useSceneStore((state) => {
    return state.at
  })

  const track = useSceneStore((state) => {
    return state.track
  })

  const isPlaying = useSceneStore((state) => {
    return state.isPlaying
  })

  const document = useSceneStore((state) => {
    return state.document
  })

  const { seconds } = document.format
  const keys = keysOf(document, { track, object })
  const isOnKey = Boolean(keyAt(keys, at))
  const PlayIcon = isPlaying ? Pause : Play
  const playLabel = isPlaying ? 'Pause' : 'Play'
  const keyLabel = isOnKey ? 'Remove key' : 'Add key'

  return (
    <div
      data-scene-timeline
      className="flex h-35 shrink-0 items-center gap-2 rounded-control glass-control p-0.5 pr-2"
    >
      <ToolButton label={playLabel} shortcut="Space" onClick={togglePlay}>
        <PlayIcon size={14} aria-hidden />
      </ToolButton>
      <div className="min-w-0 flex-1 py-1">
        <div className="flex items-center gap-2">
          <span className="w-11 shrink-0 text-xxs text-fg-3 tabular-nums">
            {(at * seconds).toFixed(1)} s
          </span>
          <Slider
            ariaLabel="Time"
            className="min-w-0 flex-1"
            size="sm"
            min={0}
            max={STEPS}
            value={Math.round(at * STEPS)}
            onValueChange={handleSeek}
          />
        </div>
        <TimelineLanes />
      </div>
      <Tooltip content={`Keep this ${KEY_LABELS[track]} at this moment (K)`}>
        <Button
          size="footer"
          variant="ghost"
          className="w-26"
          disabled={isEmpty(keys) || (isOnKey && keys.length === 1)}
          onClick={toggleKeyHere}
        >
          {keyLabel}
        </Button>
      </Tooltip>
    </div>
  )
}
