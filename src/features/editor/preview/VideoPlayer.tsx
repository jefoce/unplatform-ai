'use client'

import { useCallback } from 'react'

interface VideoPlayerProps {
  clipId: string
  src: string
  onPlayer: (clipId: string, player: HTMLVideoElement | null) => void
  onChange: () => void
}

/**
 * One muted player of the preview. The canvas shows its frames. Painting the player as well would
 * cost every fourth frame, and a player that is hidden in another way may stop in some webviews.
 */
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
      className="absolute inset-0 size-full object-contain opacity-0"
      onLoadedData={props.onChange}
      onSeeked={props.onChange}
    />
  )
}
