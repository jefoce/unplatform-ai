import { isEmpty, isNil, range } from 'lodash-es'

/** Loudness is measured this often. */
const HOP_SEC = 0.01

/** Tempo range that music really uses. */
const BPM_MIN = 70
const BPM_MAX = 180

/** Under this the sound has no steady beat, for example speech. */
const RHYTHM_MIN = 0.25

/** How strictly beats keep their distance. */
const TIGHTNESS = 100

/** Quiet parts shorter than this are a normal breath. */
const PAUSE_MIN_SEC = 0.5

/** Kept on both sides of a pause, so no word is cut off. */
const PAUSE_MARGIN_SEC = 0.12

/** A pause is this much quieter than the loud parts. */
const PAUSE_DROP_DB = 26

export interface SoundStretch {
  fromSec: number
  toSec: number
}

/** `beats` are seconds, and empty without a steady rhythm. */
export interface SoundAnalysis {
  beats: number[]
  pauses: SoundStretch[]
}

/** `samples` run from -1 to 1. */
interface Sound {
  samples: Float32Array
  rate: number
}

/** Mean power of every hop, in decibels. */
function levelsOf(sound: Sound): number[] {
  const { samples, rate } = sound
  const hop = Math.round(rate * HOP_SEC)

  return range(Math.floor(samples.length / hop)).map((index) => {
    let power = 0

    for (let at = index * hop; at < (index + 1) * hop; at += 1) {
      power += (samples[at] ?? 0) ** 2
    }

    return 10 * Math.log10(power / hop + 1e-7)
  })
}

/** Drums sit low, so the bass alone shows them best. */
function bassOf(sound: Sound): Sound {
  const { samples, rate } = sound
  const share = 1 - Math.exp((-2 * Math.PI * 160) / rate)
  const low = new Float32Array(samples.length)
  let value = 0

  for (const [at, sample] of samples.entries()) {
    value += (sample - value) * share
    low[at] = value
  }

  return { samples: low, rate }
}

/** How much louder every hop is than the one before. Beats start with a jump. */
function onsetsOf(sound: Sound): number[] {
  const full = levelsOf(sound)
  const bass = levelsOf(bassOf(sound))

  const jumps = full.map((level, at) => {
    const rise = Math.max(0, level - (full[at - 2] ?? level))
    const bassRise = Math.max(0, (bass[at] ?? 0) - (bass[at - 2] ?? bass[at] ?? 0))

    return Math.min(rise, 30) + Math.min(bassRise, 30)
  })

  const mean =
    jumps.reduce((sum, jump) => {
      return sum + jump
    }, 0) / Math.max(1, jumps.length)

  const spread = Math.sqrt(
    jumps.reduce((sum, jump) => {
      return sum + (jump - mean) ** 2
    }, 0) / Math.max(1, jumps.length),
  )

  return jumps.map((jump) => {
    return (jump - mean) / Math.max(spread, 0.001)
  })
}

/** `period` is the number of hops between two beats. */
interface Tempo {
  period: number

  /** 1 is a perfect metronome. */
  strength: number
}

function likeness(onsets: number[], lag: number): number {
  let sum = 0

  for (let at = lag; at < onsets.length; at += 1) {
    sum += (onsets[at] ?? 0) * (onsets[at - lag] ?? 0)
  }

  return sum / Math.max(1, onsets.length - lag)
}

/** The distance at which the sound resembles itself most. Tempos around 120 win a tie. */
function tempoOf(onsets: number[]): Tempo {
  const shortest = Math.floor(60 / BPM_MAX / HOP_SEC)
  const longest = Math.ceil(60 / BPM_MIN / HOP_SEC)
  const middle = 0.5 / HOP_SEC
  let best: Tempo = { period: middle, strength: 0 }
  let bestScore = 0

  for (const period of range(shortest, longest + 1)) {
    const strength = Math.max(
      likeness(onsets, period),
      likeness(onsets, period - 1),
      likeness(onsets, period + 1),
    )

    const score = strength * Math.exp(-0.5 * (Math.log2(period / middle) / 0.9) ** 2)

    if (score > bestScore) {
      bestScore = score
      best = { period, strength }
    }
  }

  return best
}

/** Beats that sit on loud starts and keep a steady distance (dynamic programming after Ellis). */
function trackBeats(onsets: number[], period: number): number[] {
  const scores: number[] = []
  const links: number[] = []

  for (const [at, onset] of onsets.entries()) {
    let best = 0
    let link = -1

    for (let from = Math.max(0, at - period * 2); from <= at - period / 2; from += 1) {
      const score = (scores[from] ?? 0) - TIGHTNESS * Math.log((at - from) / period) ** 2

      if (score > best) {
        best = score
        link = from
      }
    }

    scores.push(onset + best)
    links.push(link)
  }

  const tail = scores.slice(-period)
  let at = scores.length - tail.length + tail.indexOf(Math.max(...tail))
  const beats: number[] = []

  while (at >= 0) {
    beats.unshift(at)
    at = links[at] ?? -1
  }

  return beats
}

/** Loudest start close to a place, which may lie between two hops. */
function onsetNear(onsets: number[], place: number): number {
  const hop = Math.round(place)

  return Math.max(onsets[hop - 1] ?? 0, onsets[hop] ?? 0, onsets[hop + 1] ?? 0)
}

function meanOnset(onsets: number[], beats: number[]): number {
  const sum = beats.reduce((total, beat) => {
    return total + onsetNear(onsets, beat)
  }, 0)

  return sum / Math.max(1, beats.length)
}

/** Exact tempos to try around the rough one, as shares of it. */
const GRID_REACH = 0.05

/** A long song drifts off a grid whose tempo is only nearly right. */
const GRID_DRIFT_HOPS = 1.5

/** One steady grid over the whole sound, the best of all exact tempos and starts. */
function steadyBeats(onsets: number[], period: number): number[] {
  const count = Math.floor(onsets.length / period)
  const step = GRID_DRIFT_HOPS / count
  const steps = Math.ceil((period * GRID_REACH) / step)
  let best: number[] = []
  let bestScore = 0

  for (const at of range(-steps, steps + 1)) {
    const exact = period + at * step

    for (const start of range(0, exact, 1)) {
      const beats = range(start, onsets.length - 1, exact)
      const score = meanOnset(onsets, beats)

      if (score > bestScore) {
        bestScore = score
        best = beats
      }
    }
  }

  return best
}

/** Music made on a computer keeps one tempo. A played song may leave the grid. */
const STEADY_SHARE = 0.75

export function findBeats(sound: Sound): number[] {
  const onsets = onsetsOf(sound)
  const { period, strength } = tempoOf(onsets)

  if (onsets.length < period * 8 || strength < RHYTHM_MIN) {
    return []
  }

  const steady = steadyBeats(onsets, period)
  const free = trackBeats(onsets, period)
  const isSteady = meanOnset(onsets, steady) >= meanOnset(onsets, free) * STEADY_SHARE
  const beats = isSteady ? steady : free

  return beats.map((hop) => {
    return Math.round(hop * HOP_SEC * 1000) / 1000
  })
}

/** Stretches under a level that last long enough to count as a pause. */
function quietRuns(levels: number[], limit: number): SoundStretch[] {
  const runs: SoundStretch[] = []
  let start = 0

  // The extra loud hop at the end closes a run that reaches it.
  for (const [at, level] of [...levels, Infinity].entries()) {
    if (level < limit) {
      continue
    }

    if ((at - start) * HOP_SEC >= PAUSE_MIN_SEC) {
      runs.push({ fromSec: start * HOP_SEC, toSec: at * HOP_SEC })
    }

    start = at + 1
  }

  return runs
}

/** Quiet parts between loud ones. A recording that is quiet all over has none. */
export function findPauses(sound: Sound): SoundStretch[] {
  const levels = levelsOf(sound)

  const loud = levels.toSorted((a, b) => {
    return a - b
  })[Math.floor(levels.length * 0.9)]

  if (isNil(loud) || loud < -50) {
    return []
  }

  const limit = Math.max(-60, loud - PAUSE_DROP_DB)
  const lengthSec = levels.length * HOP_SEC

  return quietRuns(levels, limit).map((run) => {
    // At the file edges there is no word to protect.
    const isAtStart = run.fromSec === 0
    const isAtEnd = run.toSec === lengthSec

    return {
      fromSec: run.fromSec + PAUSE_MARGIN_SEC * Number(!isAtStart),
      toSec: run.toSec - PAUSE_MARGIN_SEC * Number(!isAtEnd),
    }
  })
}

export function analyseSound(sound: Sound): SoundAnalysis {
  if (isEmpty(sound.samples)) {
    return { beats: [], pauses: [] }
  }

  return { beats: findBeats(sound), pauses: findPauses(sound) }
}
