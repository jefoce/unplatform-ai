import { isNil } from 'lodash-es'

import type { MlxInstalledModel } from './installed-model'
import { type MlxRunChoice, runSigmasOf } from './model-variant'
import type { MlxRunSettings } from './run-settings'
import type { MlxSize } from './user-preset'

/** Tested at 480p only. At 768p a blue glow showed around the person. */
const FULL_SHORT_SIDE = 480

export const TWO_SIZE_RESOLUTION = '480p'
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

  // The motion fix is loaded only when the switch is on and the other parts are there.
  if (!isFitting || !hasMotionFix(choice)) {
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

function hasMotionFix(choice: MlxRunChoice): boolean {
  return choice.addOns.some((addOn) => {
    return addOn.lora?.role === 'reference-motion'
  })
}

/** Add-ons this size uses. A clip drawn in one size goes without the motion fix. */
export function sizedAddOnsOf(params: DraftParams): readonly MlxInstalledModel[] {
  const { addOns } = params.choice

  if (!isNil(runDraftOf(params))) {
    return addOns
  }

  return addOns.filter((addOn) => {
    return addOn.lora?.role !== 'reference-motion'
  })
}
