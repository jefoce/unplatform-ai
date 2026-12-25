'use client'

import { useEffect } from 'react'

import { voicesOf } from '@/core/scene/scene-document'

import { type SoundFile, voiceUrl } from './open-sound'
import { useSceneStore } from './scene-store'

/** The picture leads. A voice this far off is set right, closer ones would only crackle. */
const MAX_DRIFT_SECONDS = 0.12

/** Lets go of the file too. */
function close(player: HTMLAudioElement): void {
  player.pause()
  player.removeAttribute('src')
}

/** Plays the voices of the scene along with the playhead. */
export function useSceneVoices(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) {
      return
    }

    const players = new Map<string, HTMLAudioElement>()

    const playerOf = (key: string, voice: SoundFile): HTMLAudioElement => {
      const open = players.get(key)

      if (open) {
        return open
      }

      const player = new Audio(voiceUrl(voice))

      players.set(key, player)

      return player
    }

    const follow = () => {
      const { document, at, isPlaying } = useSceneStore.getState()
      const seconds = at * document.format.seconds
      const heard = new Set<string>()
      const known = new Set<string>()

      for (const [index, voice] of voicesOf(document).entries()) {
        // Two people may say the same words at different times.
        const key = `${String(index)}:${voice.audioId}`
        const player = playerOf(key, voice)

        known.add(key)
        const into = seconds - voice.start
        const place = into + voice.from

        if (!isPlaying || into < 0 || into >= voice.seconds) {
          continue
        }

        heard.add(key)

        if (Math.abs(player.currentTime - place) > MAX_DRIFT_SECONDS) {
          player.currentTime = place
        }

        if (player.paused) {
          // A file that is gone stays silent here. Saving the clip names the problem.
          player.play().catch(() => {})
        }
      }

      for (const [key, player] of players) {
        if (!heard.has(key)) {
          player.pause()
        }

        // The voice was removed or replaced.
        if (!known.has(key)) {
          close(player)
          players.delete(key)
        }
      }
    }

    const unsubscribe = useSceneStore.subscribe(follow)

    follow()

    return () => {
      unsubscribe()

      for (const player of players.values()) {
        close(player)
      }
    }
  }, [isActive])
}
