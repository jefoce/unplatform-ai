import { isNil } from 'lodash-es'

/** A player on screen that other features can start and follow. It has no element while only the poster shows. */
export interface StagePlayer {
  element: () => HTMLMediaElement | null
  start: () => void
}

const players = new Map<string, StagePlayer>()

/** Makes a player known while it is mounted. Returns the cleanup. */
export function registerStagePlayer(id: string, player: StagePlayer): () => void {
  players.set(id, player)

  return () => {
    if (players.get(id) === player) {
      players.delete(id)
    }
  }
}

/** The first of these players that is on screen. */
export function findStagePlayer(ids: readonly string[]): StagePlayer | null {
  for (const id of ids) {
    const player = players.get(id)

    if (!isNil(player)) {
      return player
    }
  }

  return null
}
