'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { SoundTarget } from '@/core/sound-mix/api'
import type { SoundMix } from '@/core/sound-mix/mix'
import { PART_RATE } from '@/core/sound-mix/preview-chunks'
import { fetchSoundMixParts } from '@/lib/api/sound-mix'
import { toastError } from '@/lib/notify'
import { pause } from '@/lib/pause'
import { findStagePlayer } from '@/lib/stage-players'

import { followMedia } from './follow-media'
import { PartsPlayer } from './parts-player'
import { runSoundJob } from './run-sound-job'

/** The video element appears a moment after its poster was asked to play. */
const ELEMENT_WAIT_MS = 5000
const ELEMENT_STEP_MS = 50

async function startStage(ids: readonly string[]): Promise<HTMLMediaElement> {
  const stage = findStagePlayer(ids)

  stage?.start()

  for (let waited = 0; waited < ELEMENT_WAIT_MS; waited += ELEMENT_STEP_MS) {
    const element = stage?.element()

    if (!isNil(element)) {
      return element
    }

    await pause(ELEMENT_STEP_MS)
  }

  throw new Error('The player did not start')
}

/** One preview from its start to its end. */
class Session {
  readonly context = new AudioContext({ sampleRate: PART_RATE })
  player: PartsPlayer | null = null
  release: (() => void) | null = null
  isOver = false

  end(): void {
    if (this.isOver) {
      return
    }

    this.isOver = true
    this.release?.()
    void this.context.close()
  }
}

interface SoundPreviewParams {
  target: SoundTarget

  /** Players that can show the file, the most likely first. */
  stageIds: readonly string[]
  mix: SoundMix
}

export interface SoundPreview {
  isListening: boolean
  listen: () => Promise<void>
  stop: () => void
}

/** Plays the file on screen with the volumes of the sliders. Nothing is saved. */
export function useSoundPreview(params: SoundPreviewParams): SoundPreview {
  const { target, stageIds, mix } = params
  const [isListening, setIsListening] = useState(false)
  const session = useRef<Session | null>(null)
  const latestMix = useRef(mix)

  useEffect(() => {
    latestMix.current = mix
    session.current?.player?.setMix(mix)
  }, [mix])

  useEffect(() => {
    return () => {
      session.current?.end()
    }
  }, [])

  const stop = () => {
    session.current?.end()
    session.current = null
    setIsListening(false)
  }

  const listen = async () => {
    stop()

    // Made during the click. A browser keeps a context silent that comes later.
    const current = new Session()

    session.current = current
    void current.context.resume()

    const parts = await runSoundJob({
      target,
      label: 'Splitting',
      failText: 'The sound could not be split',
      run: (request) => {
        return fetchSoundMixParts({ target, ...request })
      },
    })

    if (isNil(parts) || current.isOver) {
      current.end()

      return
    }

    try {
      const media = await startStage(stageIds)

      if (current.isOver) {
        return
      }

      current.player = new PartsPlayer({
        context: current.context,
        parts,
        onFailed: () => {
          if (session.current === current) {
            stop()
            toast.error('The sound could not be loaded. Try again')
          }
        },
      })

      current.player.setMix(latestMix.current)
      current.release = followMedia(media, current.player)
      setIsListening(true)
    } catch (error) {
      current.end()
      toastError(error, 'Could not play this')
    }
  }

  return { isListening, listen, stop }
}
