import { isNil } from 'lodash-es'

import { gbText, type MlxMemoryView } from '@/core/mlx/memory'
import { mlxVariantIdOf } from '@/core/mlx/model-variant'
import { checkMlxMemory } from '@/lib/api/mlx'
import { confirmAction } from '@/ui/confirm'

interface MlxRunInput {
  presetId: string
  resolution: string | null
  aspectRatio: string
  duration?: number
}

function swapMessage(view: MlxMemoryView): string {
  const { neededBytes, freeBytes } = view

  return [
    `This run needs about ${gbText(neededBytes)} and ${gbText(freeBytes)} is free.`,
    `macOS is likely to move about ${gbText(neededBytes - freeBytes)} between memory and the SSD, many times over.`,
    'The run gets much slower and the Mac may freeze.',
    'Swap writes wear out the SSD, and that cannot be undone.',
    'Closing apps or choosing a smaller size avoids it.',
  ].join(' ')
}

/** Checked first, so a run on any other provider starts without a delay. */
export function isMlxPreset(presetId: string): boolean {
  return !isNil(mlxVariantIdOf(presetId))
}

/** Asks before a run on this Mac would use swap. True when it may start. */
export async function confirmMlxMemory(input: MlxRunInput): Promise<boolean> {
  const model = mlxVariantIdOf(input.presetId)

  if (isNil(model)) {
    return true
  }

  const run = {
    model,
    resolution: input.resolution ?? '',
    aspectRatio: input.aspectRatio,
    seconds: input.duration ?? null,
  }

  const view = await checkMlxMemory({ ...run, isAccepted: false })

  if (view.neededBytes <= view.freeBytes) {
    return true
  }

  const isConfirmed = await confirmAction({
    title: 'Not enough memory: this run is likely to use swap',
    message: swapMessage(view),
    confirmLabel: 'Run anyway',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })

  if (isConfirmed) {
    await checkMlxMemory({ ...run, isAccepted: true })
  }

  return isConfirmed
}
