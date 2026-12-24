import type { MlxModelKind } from './mlx-layouts'
import type { MlxDecoder } from './run-settings'
import type { MlxSize } from './user-preset'

/** What decides how much memory a run takes. */
export interface MlxRunShape extends MlxSize {
  kind: MlxModelKind

  /** Original model. */
  base: string
  weightsBytes: number

  /** Files of the LoRAs and add-ons of the run. */
  adapterBytes: number

  /** Drawn at half size, then in tiles, so its full size never adds to the peak. */
  isEnlarged: boolean

  /** Length of a video, null for an image. */
  seconds: number | null

  /** Pictures to edit, or that the prompt of a video names. Reading them counts when layers are streamed. */
  hasReferences: boolean

  /** Chosen for a video. Null lets the app choose. */
  decoder: MlxDecoder | null

  /** The MiniMax-H3 engine, which reads most of the model from disk while it runs. */
  isH3: boolean

  /** Reads every layer from the disk when it is due, so the model never has to fit in memory. */
  isStreamed: boolean
}
