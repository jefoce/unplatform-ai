'use client'

import { useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { usePlaybackStore } from './playback-store'
import { playerDrift } from './preview/drift-report'

function isWanted(): boolean {
  return new URLSearchParams(window.location.search).get('drift') === '1'
}

/** Sync numbers for a test run, only with `drift=1` in the address. */
export function DriftReport() {
  const engine = usePlaybackStore((state) => {
    return state.engine
  })

  const isPlaying = usePlaybackStore((state) => {
    return state.isPlaying
  })

  useEffect(() => {
    if (isWanted()) {
      engine?.recorder.enable()
    }
  }, [engine])

  if (isNil(engine) || isPlaying || isEmpty(engine.recorder.samples)) {
    return null
  }

  const players = playerDrift(engine.recorder.samples)
  const text = JSON.stringify({ players, joins: engine.sync.joinCount }, null, 1)

  return (
    <pre data-drift className="absolute right-4 bottom-4 max-h-60 overflow-auto bg-page text-xxs">
      {text}
    </pre>
  )
}
