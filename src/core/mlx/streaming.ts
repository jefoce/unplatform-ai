import { isNil } from 'lodash-es'

import type { MlxLoadBits } from './installed-model'
import { estimateMlxMemoryBytes, isH3Base } from './memory'
import type { MlxRunShape } from './run-shape'

/** Tried with streamed layers, by the start of the original name. Another one could fail halfway. */
const STREAMED_IMAGES = [
  'black-forest-labs/flux.2-klein',
  'black-forest-labs/flux-3-image-klein',
  'black-forest-labs/flux.1-dev',
  'black-forest-labs/flux.1-schnell',
  'black-forest-labs/flux.1-krea-dev',
  'tongyi-mai/z-image',
  'baidu/ernie-image',
  'openmoss-team/moss-image',
  'qwen/qwen-image-2.1',
  'krea/krea-2',
  'ideogram-ai/ideogram-4.6',
  'circlestone-labs/anima',
]

const LTX = 'lightricks/ltx-2.5'

interface StreamableRun {
  base: string

  /** Reduced while loading, the weights are not the ones in the files, so no layer can come from there. */
  loadBits: MlxLoadBits | null
  isUnverified: boolean

  /** MiniMax-H3 for references is read in another way, which keeps it in memory. */
  hasReferenceModel: boolean
}

/** Whether the engine can read the layers of a model from the disk while it runs. */
export function canStreamRun(run: StreamableRun): boolean {
  const { base, loadBits, isUnverified, hasReferenceModel } = run
  const name = base.toLowerCase()

  if (isUnverified || hasReferenceModel) {
    return false
  }

  if (isH3Base(base) || name === LTX) {
    return true
  }

  return (
    isNil(loadBits) &&
    STREAMED_IMAGES.some((start) => {
      return name.startsWith(start)
    })
  )
}

interface FitRunParams {
  shape: MlxRunShape
  budgetBytes: number
  canStream: boolean
}

/** A run that does not fit in memory streams its layers. It takes longer, and the Mac never swaps for it. */
export function fitRunShape(params: FitRunParams): MlxRunShape {
  const { shape, budgetBytes, canStream } = params
  const inMemory = { ...shape, isStreamed: false }

  if (!canStream || estimateMlxMemoryBytes(inMemory) <= budgetBytes) {
    return inMemory
  }

  return { ...shape, isStreamed: true }
}
