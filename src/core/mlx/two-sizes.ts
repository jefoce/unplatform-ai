import { isNil } from 'lodash-es'

import { activeAddOnOf, ADD_ON_CHOICES, referenceModelOf } from './add-ons'
import type { MlxInstalledModel } from './installed-model'
import { type MlxRunChoice, runSigmasOf } from './model-variant'
import type { MlxRunSettings } from './run-settings'
import type { MlxSize } from './user-preset'

/** Tested at 480p only. At 768p a blue glow showed around the person. */
const FULL_SHORT_SIDE = 480
const DRAFT_SHORT_SIDE = 256
const DRAFT_STEP = 32

/** The small size, and how many of the steps are drawn at it. */
export interface MlxDraft extends MlxSize {
  steps: number
}

interface DraftParams extends MlxSize {
  choice: MlxRunChoice
  settings: MlxRunSettings
}

/** Null when every step runs at full size. */
export function runDraftOf(params: DraftParams): MlxDraft | null {
  const { width, height, choice, settings } = params
  const isFitting = Math.min(width, height) === FULL_SHORT_SIDE
  const isWanted = settings.isTwoSize === true && isFitting

  if (!isWanted || !hasSpeedForTwoSizes(choice)) {
    return null
  }

  const sigmas = runSigmasOf(choice, settings.steps)

  // Another number of steps than the speed add-on was made for has no known place to change size.
  if (isNil(sigmas)) {
    return null
  }

  return {
    width: draftSide(width),
    height: draftSide(height),
    steps: Math.floor((sigmas.length - 1) / 2),
  }
}

function draftSide(side: number): number {
  const scaled = (side * DRAFT_SHORT_SIDE) / FULL_SHORT_SIDE

  return Math.round(scaled / DRAFT_STEP) * DRAFT_STEP
}

/** The change of size needs a sampler that adds fresh noise after every step. */
function hasSpeedForTwoSizes(choice: MlxRunChoice): boolean {
  return choice.addOns.some((addOn) => {
    return addOn.lora?.role === 'reference-speed' && addOn.lora.isRenoised
  })
}

type TwoSizeModel = Pick<MlxInstalledModel, 'id' | 'base' | 'lora' | 'settings'>

/** Whether the settings of a model offer the switch: with both add-ons it needs, and both on. */
export function canDrawTwoSizes(model: TwoSizeModel, installed: readonly TwoSizeModel[]): boolean {
  const context = { model, installed }

  const choice = ADD_ON_CHOICES.find((item) => {
    return item.id === 'reference-speed'
  })

  if (isNil(choice) || isNil(referenceModelOf(context))) {
    return false
  }

  return activeAddOnOf(choice, context)?.lora?.isRenoised === true
}
