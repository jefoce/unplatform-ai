/** Film runs at this rate, also in a clip with more frames, so its grain and shake look the same. */
export const FILM_FPS = 24

/** A picture on the timeline repeats its film frames after this many, two seconds. */
export const STILL_FILM_FRAMES = 48

/** Film frame at one moment of a clip. The small extra keeps a rounded time in its own frame. */
export function filmFrame(seconds: number): number {
  return Math.floor(seconds * FILM_FPS + 0.01)
}
