import { isEmpty, isNil } from 'lodash-es'

import { gbText } from '@/core/mlx/memory'
import { memoryIssueOf, type MlxMemoryView } from '@/core/mlx/memory-view'
import { mlxModelIdOf } from '@/core/mlx/model-variant'
import { findPreset } from '@/core/presets'
import { type LocalOptions, localRunFor } from '@/core/presets/common/local-options'
import { findImagePreset } from '@/core/presets/image'
import type { LocalRun } from '@/core/schemas/local-run'
import { checkMlxMemory } from '@/lib/api/mlx'
import { confirmAction } from '@/ui/confirm'

interface MlxRunInput {
  presetId: string
  resolution: string | null
  aspectRatio: string
  duration?: number

  /** Tab of a video. References of the other tab stay out of the run. */
  tab?: string
  references?: readonly string[]
  local?: LocalRun | null
}

function optionsOf(presetId: string): LocalOptions | undefined {
  return findImagePreset(presetId)?.local ?? findPreset(presetId)?.local
}

interface MemoryQuestion {
  title: string
  message: string
  tone: 'danger' | 'default'
}

function swapQuestion(view: MlxMemoryView): MemoryQuestion {
  const { neededBytes, freeBytes } = view

  const message = [
    `This run needs about ${gbText(neededBytes)} and ${gbText(freeBytes)} is free.`,
    `macOS is likely to move about ${gbText(neededBytes - freeBytes)} between memory and the SSD, many times over.`,
    'The run gets much slower and the Mac may freeze.',
    'Swap writes wear out the SSD, and that cannot be undone.',
    'Closing apps or choosing a smaller size avoids it.',
  ].join(' ')

  return {
    title: 'Not enough memory: this run is likely to use swap',
    message,
    tone: 'danger',
  }
}

/** The Mac has room. Only the user's own limit is in the way. */
function limitQuestion(view: MlxMemoryView): MemoryQuestion {
  const { neededBytes, freeBytes, limitBytes } = view

  const message = [
    `This run needs about ${gbText(neededBytes)}, and your limit is ${gbText(limitBytes)}.`,
    `${gbText(freeBytes)} is free, so it fits on this Mac, with less left for other apps.`,
    'You can change the limit in Settings > Engine.',
  ].join(' ')

  return { title: 'This run goes above your memory limit', message, tone: 'default' }
}

/** Checked first, so a run on any other provider starts without a delay. */
export function isMlxPreset(presetId: string): boolean {
  return !isNil(mlxModelIdOf(presetId))
}

/** Asks before a run on this Mac would use swap or pass the user's limit. True when it may start. */
export async function confirmMlxMemory(input: MlxRunInput): Promise<boolean> {
  const model = mlxModelIdOf(input.presetId)

  if (isNil(model)) {
    return true
  }

  const run = {
    model,
    resolution: input.resolution ?? '',
    aspectRatio: input.aspectRatio,
    seconds: input.duration ?? null,
    hasReferences: input.tab !== 'frames' && !isEmpty(input.references),
    local: localRunFor(input.local, optionsOf(input.presetId)),
  }

  const view = await checkMlxMemory({ ...run, accepted: null })
  const issue = memoryIssueOf(view)

  if (isNil(issue)) {
    return true
  }

  const hasSwap = issue === 'swap'
  const askAbout = hasSwap ? swapQuestion : limitQuestion

  const isConfirmed = await confirmAction({
    ...askAbout(view),
    confirmLabel: 'Run anyway',
    cancelLabel: 'Cancel',
  })

  if (isConfirmed) {
    // The amount from the window, not a new one. Memory can change while it is open.
    await checkMlxMemory({ ...run, accepted: { bytes: view.neededBytes, hasSwap } })
  }

  return isConfirmed
}
