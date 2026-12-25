'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import type { EditorClip, EditorProject } from '@/core/editor/types'
import { editorMediaUrl } from '@/lib/api/editor'

import { useEditorStore } from '../editor-store'
import { usePlaybackStore } from '../playback-store'
import { videosNear } from './playables'
import { usePreviewMemory } from './preview-memory-store'
import { VideoPlayer } from './VideoPlayer'

interface MediaPlayersProps {
  project: EditorProject
  onPlayer: (clipId: string, player: HTMLVideoElement | null) => void
  onChange: () => void
}

/** Players around the playhead. They sit under the canvas, which paints their frames. */
export function MediaPlayers(props: MediaPlayersProps) {
  const { project } = props

  // Whole seconds are enough to decide which players exist.
  const second = usePlaybackStore((state) => {
    return Math.floor(state.timeSec)
  })

  const { ready, mode } = usePreviewMemory(
    useShallow((state) => {
      return { ready: state.ready, mode: state.mode }
    }),
  )

  const isPlaying = usePlaybackStore((state) => {
    return state.isPlaying
  })

  const isDragging = useEditorStore((state) => {
    return !isNil(state.base)
  })

  const clips = useMemo(() => {
    let finished: EditorClip[] = []

    if (!isDragging) {
      finished = ready.map((piece) => {
        return piece.clip
      })
    }

    return videosNear({ project, timeSec: second, finished, isPlaying })
  }, [project, second, ready, isPlaying, isDragging])

  const kind = mode === 'quality' ? 'video-hq' : 'video'

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {clips.map((clip) => {
        const piece = ready.find((entry) => {
          return entry.clip.id === clip.id
        })

        return (
          <VideoPlayer
            key={clip.id}
            clipId={clip.id}
            src={piece?.url ?? editorMediaUrl(kind, clip.sourceRef)}
            onPlayer={props.onPlayer}
            onChange={props.onChange}
          />
        )
      })}
    </div>
  )
}
