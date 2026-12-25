import { clamp, isNil } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import type { ClipTime } from './clip'
import { segmentOf } from './key-track'
import { groundDistance } from './object-path'
import type { ObjectKey, SceneObject } from './scene-object'

/** Meters per second, every second. */
export const GRAVITY = 9.81

/** Less way on the ground than this is standing still. */
const STANDS = 0.3

/** One leg through the air, in seconds from the key before it. */
export interface Flight {
  from: ObjectKey
  to: ObjectKey
  seconds: number
  total: number

  /** Leaves the ground and comes down again. */
  start: number
  end: number

  /** Keeps moving on the ground before and after it. */
  isRunIn: boolean
  isRunOut: boolean
}

type FlightPlan = Pick<Flight, 'start' | 'end' | 'isRunIn' | 'isRunOut'>

/** Time a fall takes. */
function fallSeconds(meters: number): number {
  return Math.sqrt((2 * Math.max(0, meters)) / GRAVITY)
}

interface Leg {
  object: SceneObject
  from: ObjectKey
  to: ObjectKey
  total: number
}

function isWalking(from: ObjectKey | undefined, to: ObjectKey | undefined): boolean {
  if (!from || !to || to.way === 'throw' || to.way === 'drop') {
    return false
  }

  return groundDistance(from.position, to.position) > STANDS
}

/** Bending the knees first and standing up after. Shorter while running. */
const READY_SECONDS = 0.42
const SETTLE_SECONDS = 0.45
const STRIDE_SECONDS = 0.16

/** A jump on the spot, and how much higher a longer one goes. */
const HOP = 0.3
const HOP_PER_METER = 0.1
const HIGHEST_HOP = 0.8

function planJump(leg: Leg): FlightPlan {
  const { object, from, to, total } = leg
  const index = object.keys.indexOf(from)
  const isRunIn = isWalking(object.keys[index - 1], from)
  const isRunOut = isWalking(to, object.keys[index + 2])
  const rise = to.position[1] - from.position[1]
  const way = groundDistance(from.position, to.position)
  const hop = Math.min(HIGHEST_HOP, HOP + way * HOP_PER_METER) * from.scale[1]
  const air = fallSeconds(hop + Math.max(0, rise)) + fallSeconds(hop + Math.max(0, -rise))
  const ready = isRunIn ? STRIDE_SECONDS : READY_SECONDS
  const settle = isRunOut ? STRIDE_SECONDS : SETTLE_SECONDS

  // Too little time makes everything quicker, and the jump lower.
  const squeeze = Math.min(1, total / (ready + air + settle))
  const end = total - settle * squeeze

  return { isRunIn, isRunOut, end, start: end - air * squeeze }
}

/** A throw of this time goes about 4 m up. Longer ones wait before they leave. */
const LONGEST_THROW = 1.8

function planThrow(leg: Leg): FlightPlan {
  const { from, to, total } = leg
  const drop = Math.abs(to.position[1] - from.position[1])
  const air = Math.min(total, Math.max(LONGEST_THROW, fallSeconds(drop) * 1.2))

  return { start: total - air, end: total, isRunIn: false, isRunOut: false }
}

function planOf(leg: Leg): FlightPlan {
  if (leg.to.way === 'jump') {
    return planJump(leg)
  }

  if (leg.to.way === 'throw') {
    return planThrow(leg)
  }

  return { start: 0, end: leg.total, isRunIn: false, isRunOut: false }
}

/** The flight an object is in at this moment, with the time on the ground around it. */
export function flightAt(object: SceneObject, time: ClipTime): Flight | null {
  const { from, to } = segmentOf(object.keys, time.at)

  if (from === to || isNil(to.way)) {
    return null
  }

  const total = (to.at - from.at) * time.clipSeconds
  const seconds = (time.at - from.at) * time.clipSeconds

  return { from, to, total, seconds, ...planOf({ object, from, to, total }) }
}

/** 0 when it leaves the ground, 1 when it lands. */
export function airShare(flight: Flight): number {
  const { start, end, seconds } = flight

  return clamp((seconds - start) / Math.max(0.001, end - start), 0, 1)
}

/** Every bounce comes back with this share of the speed. */
const BOUNCE = 0.55

/** And gets this share as far. */
const HOP_WAY = 0.8
const LOWEST_BOUNCE = 0.012

/** Lower than this nothing falls, it rolls to a stop. */
const LOWEST_FALL = 0.02

interface FlightSpot {
  height: number

  /** Share of the way on the ground. */
  share: number
}

function rolling(flight: Flight): FlightSpot {
  const { from, to, seconds, total } = flight
  const left = 1 - seconds / total
  const share = 1 - left * left

  return { share, height: from.position[1] + (to.position[1] - from.position[1]) * share }
}

/** A fall and its bounces, each shorter and lower than the one before. */
function falling(flight: Flight): FlightSpot {
  const { from, to, seconds, total } = flight
  const [floor, top] = [to.position[1], from.position[1]]
  const fall = Math.min(total, fallSeconds(top - floor))
  const pull = (2 * (top - floor)) / (fall * fall)
  const hops: number[] = []
  let used = fall
  let speed = BOUNCE

  while (used + 2 * fall * speed <= total && (top - floor) * speed * speed > LOWEST_BOUNCE) {
    hops.push(2 * fall * speed)
    used += 2 * fall * speed
    speed *= BOUNCE
  }

  let goal = fall

  for (const [index, hop] of hops.entries()) {
    goal += hop * HOP_WAY ** (index + 1)
  }

  if (seconds <= fall) {
    return { height: top - (pull * seconds * seconds) / 2, share: seconds / goal }
  }

  let since = seconds - fall
  let gone = fall

  for (const [index, hop] of hops.entries()) {
    const slowed = HOP_WAY ** (index + 1)

    if (since < hop) {
      const height = floor + (pull / 2) * since * (hop - since)

      return { height, share: (gone + since * slowed) / goal }
    }

    since -= hop
    gone += hop * slowed
  }

  return { height: floor, share: 1 }
}

/** An arc between two heights that takes exactly this long, as gravity makes it. */
function arching(flight: Flight): FlightSpot {
  const { from, to, start, end, seconds, total, isRunIn, isRunOut } = flight
  const share = airShare(flight)
  const [low, high] = [from.position[1], to.position[1]]
  const arc = (GRAVITY / 2) * (end - start) ** 2 * share * (1 - share)
  const leaves = isRunIn ? 0 : start
  const stops = isRunOut ? total : end

  return {
    height: low + (high - low) * share + arc,
    share: clamp((seconds - leaves) / Math.max(0.001, stops - leaves), 0, 1),
  }
}

function spotOf(flight: Flight): FlightSpot {
  const { from, to } = flight

  if (to.way !== 'drop') {
    return arching(flight)
  }

  if (from.position[1] - to.position[1] < LOWEST_FALL) {
    return rolling(flight)
  }

  return falling(flight)
}

interface FlightPlace {
  position: Vec3
  share: number
}

export function placeInFlight(flight: Flight): FlightPlace {
  const { from, to } = flight
  const { height, share } = spotOf(flight)

  return {
    share,
    position: [
      from.position[0] + (to.position[0] - from.position[0]) * share,
      height,
      from.position[2] + (to.position[2] - from.position[2]) * share,
    ],
  }
}
