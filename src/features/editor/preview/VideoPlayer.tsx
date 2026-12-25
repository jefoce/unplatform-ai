'use client'

import { useCallback } from 'react'

interface VideoPlayerProps {
  clipId: string
  src: string
  onPlayer: (clipId: string, player: HTMLVideoElement | null) => void
  onChange: () => void
}

/** One muted player of the preview. */
export function VideoPlayer(props: VideoPlayerProps) {
  const { clipId, src, onPlayer } = props

  const setPlayer = useCallback(
    (player: HTMLVideoElement | null) => {
      onPlayer(clipId, player)
    },
    [clipId, onPlayer],
  )

  return (
    <video
      ref={setPlayer}
      src={src}
      preload="auto"
      muted
      playsInline
      className="absolute inset-0 size-full object-contain"
      onLoadedData={props.onChange}
      onSeeked={props.onChange}
    />
  )
}
