import { isNil } from 'lodash-es'

import type { FrameRule } from './node-table'
import type { LengthPlan, ModelPlan } from './plan-types'

/** The lengths the app may offer, in whole seconds. */
export interface DurationRange {
  min: number
  max: number
  value: number
  step: number
}

/** Used when the app does not control the length. */
export const NO_CONTROL: DurationRange = { min: 1, max: 10, value: 5, step: 1 }

/** Longest choice when neither the node nor the saved clip asks for more. */
const USUAL_MAX = 10

interface FrameParams extends FrameRule {
  fps: number
}

/** The same rounding as `round_frames` in the pack, which turns seconds into a frame count. */
export function roundFrames(seconds: number, params: FrameParams): number {
  const { fps, mod, add } = params
  const count = Math.trunc((Math.max(0, seconds) * fps - add) / mod + 0.5) * mod + add

  return Math.max(add, count)
}

/** What the node gets for one choice, in the unit of its own limits. */
function nodeValue(length: LengthPlan, params: ChoiceParams): number {
  const { seconds, fps } = params

  if (length.limits.unit === 'seconds') {
    return seconds
  }

  return roundFrames(seconds, { fps, ...length.frames })
}

interface ChoiceParams {
  seconds: number
  fps: number
}

function isInside(value: number, length: LengthPlan): boolean {
  const { min, max } = length.limits

  return value >= (min ?? 0) && value <= (max ?? Infinity)
}

/** True when a length is one of the node's own steps. Fractions such as 0.1 are never quite exact. */
function isOnGrid(seconds: number, length: LengthPlan): boolean {
  const { min, step } = length.limits

  if (isNil(step) || step <= 0) {
    return true
  }

  const steps = (seconds - (min ?? 0)) / step

  return Math.abs(steps - Math.round(steps)) < 1e-6
}

/** Every whole second the node accepts, up to the usual or the saved length. */
function wholeSeconds(length: LengthPlan, params: ChoiceParams): number[] {
  const { seconds: saved, fps } = params

  // A saved value between two steps shows that the node does not insist on them.
  const hasGrid = length.unit === 'seconds' && !length.hasFormula && isOnGrid(saved, length)
  const highest = Math.max(USUAL_MAX, Math.round(saved))

  return Array.from({ length: highest }, (_, index) => {
    return index + 1
  }).filter((seconds) => {
    return (
      (!hasGrid || isOnGrid(seconds, length)) &&
      isInside(nodeValue(length, { seconds, fps }), length)
    )
  })
}

function savedSeconds(length: LengthPlan, fps: number): number {
  if (length.unit === 'frames') {
    return length.value / fps
  }

  return length.value
}

/** False when the saved value itself does not fit the limits, so they cannot be about this box. */
function fitsSaved(length: LengthPlan, fps: number): boolean {
  if (length.unit === length.limits.unit) {
    return isInside(length.value, length)
  }

  return isInside(nodeValue(length, { seconds: savedSeconds(length, fps), fps }), length)
}

/** True when the starting choice gives another length than the saved one. */
function isChanged(length: LengthPlan, choice: ChoiceParams): boolean {
  if (length.unit === 'frames') {
    return roundFrames(choice.seconds, { fps: choice.fps, ...length.frames }) !== length.value
  }

  return choice.seconds !== length.value
}

function readable(seconds: number): string {
  return String(Math.round(seconds * 100) / 100)
}

/** Removes the control, so the copy keeps the length it was saved with. */
function keepSaved(plan: ModelPlan, saved: number): void {
  const fixed = Math.max(1, Math.round(saved))

  plan.length = null
  plan.duration = { min: fixed, max: fixed, value: fixed, step: 1 }

  plan.notes.push(
    `The length stays as saved, about ${readable(saved)} seconds. The app only uses whole seconds, and this node accepts none of them.`,
  )
}

/**
 * Decides which lengths the app offers. The app and the pack only take whole seconds, so each one
 * is checked against what the node accepts. Runs after the frame rate is known.
 */
export function planDuration(plan: ModelPlan): void {
  const { length, fps } = plan

  if (isNil(length)) {
    return
  }

  const saved = savedSeconds(length, fps)
  let checked = length

  if (!fitsSaved(length, fps)) {
    // Directly on the node, the original is already refused. Behind a formula, units can differ.
    if (!length.hasFormula) {
      keepSaved(plan, saved)

      return
    }

    checked = { ...length, limits: { ...length.limits, min: null, max: null } }
  }

  const choices = wholeSeconds(checked, { seconds: saved, fps })
  const [min, second] = choices
  const max = choices.at(-1)

  if (isNil(min) || isNil(max)) {
    keepSaved(plan, saved)

    return
  }

  const value = choices.reduce((best, item) => {
    if (Math.abs(item - saved) < Math.abs(best - saved)) {
      return item
    }

    return best
  }, min)

  plan.duration = { min, max, value, step: (second ?? value + 1) - min }

  if (isChanged(length, { seconds: value, fps })) {
    plan.notes.push(
      `The saved length is ${readable(saved)} seconds. The app only uses whole seconds, so it starts at ${String(value)}.`,
    )
  }
}
