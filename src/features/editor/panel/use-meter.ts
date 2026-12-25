'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { usePlaybackStore } from '../playback-store'

/** Share of the old level the meter keeps per frame, so it falls slowly. */
const METER_FALL = 0.9

/** Uncovers one element with the level of a track. Null reads the master. */
export function useMeter(trackId: string | null) {
  const meterRef = useRef<HTMLDivElement>(null)

  const isPlaying = usePlaybackStore((state) => {
    return state.isPlaying
  })

  useEffect(() => {
    let level = 0
    let frame = 0

    const update = (): void => {
      const board = usePlaybackStore.getState().engine?.board
      const now = Number(isPlaying) * (board?.level(trackId) ?? 0)

      level = Math.max(now, level * METER_FALL)

      if (!isNil(meterRef.current)) {
        meterRef.current.style.clipPath = `inset(${100 - Math.min(1, Math.sqrt(level)) * 100}% 0 0 0)`
      }

      if (isPlaying || level > 0.001) {
        frame = requestAnimationFrame(update)
      }
    }

    update()

    return () => {
      cancelAnimationFrame(frame)
    }
  }, [trackId, isPlaying])

  return meterRef
}
