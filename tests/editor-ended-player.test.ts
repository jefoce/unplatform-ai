// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'

import { PlayerSync } from '@/features/editor/preview/player-sync'

import { editorClip as clip } from './helpers/editor-project'

/** A video whose picture is over while its clip goes on, because its sound is longer. */
function endedPlayer() {
  const player = document.createElement('video')
  const play = vi.fn().mockResolvedValue(undefined)

  Object.defineProperties(player, {
    ended: { value: true },
    paused: { value: true },
    readyState: { value: 4 },
    play: { value: play },
  })

  return { player, play }
}

it('leaves a player at its end on the last frame', () => {
  const { player, play } = endedPlayer()
  const target = { clip: clip({}), player, timelineSec: 1.9, fps: 24 }

  new PlayerSync().run(target)
  expect(play).not.toHaveBeenCalled()
})
