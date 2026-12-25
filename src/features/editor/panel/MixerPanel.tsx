'use client'

import { isNil } from 'lodash-es'

import { patchTrack } from '@/core/editor/edits'
import { trackClips } from '@/core/editor/timeline-math'

import { useEditorStore } from '../editor-store'
import { MixerStrip } from './MixerStrip'

/** One fader with a meter per track, and the master. */
export function MixerPanel() {
  const project = useEditorStore((state) => {
    return state.project
  })

  const drag = useEditorStore((state) => {
    return state.drag
  })

  if (isNil(project)) {
    return null
  }

  const handleMaster = (masterVolume: number) => {
    drag((current) => {
      return { ...current, masterVolume }
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div className="flex min-h-0 flex-1 justify-between gap-1">
        {project.tracks.map((track) => {
          const handleVolume = (volume: number) => {
            drag((current) => {
              return patchTrack(current, { id: track.id, volume })
            })
          }

          const hasSound = trackClips(project, track.id).some((clip) => {
            return clip.hasAudio
          })

          return (
            <MixerStrip
              key={track.id}
              label={track.id}
              trackId={track.id}
              volume={track.volume}
              isDimmed={track.isMuted || !hasSound}
              onChange={handleVolume}
            />
          )
        })}
        <div className="w-px bg-line-strong" />
        <MixerStrip
          label="Master"
          trackId={null}
          volume={project.masterVolume}
          isDimmed={false}
          onChange={handleMaster}
        />
      </div>
      <p className="text-xxs text-fg-3">
        100% keeps the original level. Double-click a fader to reset it
      </p>
    </div>
  )
}
