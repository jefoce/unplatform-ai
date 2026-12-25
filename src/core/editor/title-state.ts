import { clamp, isEmpty, isNil, map, omit } from 'lodash-es'

import { glide } from './easing'
import { clipAt } from './setting-points'
import { cueAt, wordAt } from './title-cues'
import type { ClipTitle, TitleCue, TitleLoop, TitleMove } from './title-schema'
import type { EditorClip } from './types'

const TIME_FIELDS = ['cues', 'moveIn', 'moveOut', 'loop', 'inSec', 'outSec', 'text'] as const

/** Looks of the letters, without anything that happens over time. */
export type TitleLook = Omit<ClipTitle, (typeof TIME_FIELDS)[number]>

/**
 * Everything one picture of a title depends on. Two frames with the same state look the same,
 * so the preview draws and the export uploads each state once.
 */
export interface TitleState {
  look: TitleLook

  /** Lines of a title. A caption has none, its words wrap by themselves. */
  lines: string[]
  words: string[]

  /** Caption word being said. */
  activeWord: number
  move: TitleMove

  /** How far the move is done: 0 hidden, 1 in place. */
  share: number
  isLeaving: boolean
  loop: TitleLoop

  /** Place inside one repetition, 0 to 1. */
  phase: number
}

const LOOP_SEC = {
  none: 1,
  pulse: 1,
  float: 2,
  wave: 1.2,
  shake: 0.4,
  swing: 2,
  flicker: 1,
  glitch: 1.5,
} satisfies Record<TitleLoop, number>

interface TitleSpan {
  fps: number
  length: number

  /** Frames since the title or the caption came in. */
  frame: number
}

type MoveState = Pick<TitleState, 'move' | 'share' | 'isLeaving'>

const REST_MOVE: MoveState = { move: 'none', share: 1, isLeaving: false }

function moveAt(title: ClipTitle, span: TitleSpan): MoveState {
  const { frame, length, fps } = span
  // A short caption still needs a moment without movement.
  const longest = Math.floor(length / 2.5)
  const inFrames = Math.min(Math.round(title.inSec * fps), longest)
  const outFrames = Math.min(Math.round(title.outSec * fps), longest)
  const left = length - frame

  if (title.moveIn !== 'none' && frame < inFrames) {
    return { move: title.moveIn, share: (frame + 1) / (inFrames + 1), isLeaving: false }
  }

  if (title.moveOut !== 'none' && left <= outFrames) {
    return { move: title.moveOut, share: left / (outFrames + 1), isLeaving: true }
  }

  return REST_MOVE
}

function loopPhase(loop: TitleLoop, at: Pick<TitleSpan, 'frame' | 'fps'>): number {
  if (loop === 'none') {
    return 0
  }

  // Whole frames, so every repetition shows the same pictures again.
  const period = Math.max(1, Math.round(LOOP_SEC[loop] * at.fps))

  return (at.frame % period) / period
}

interface SpanParams extends FrameClock {
  cue: TitleCue | null
}

function spanOf(clip: EditorClip, at: SpanParams): TitleSpan {
  const { cue } = at

  if (isNil(cue)) {
    return { fps: at.fps, frame: at.frame, length: clip.durationFrames }
  }

  return { fps: at.fps, frame: at.frame - cue.frame, length: cue.endFrame - cue.frame }
}

export interface FrameClock {
  frame: number
  fps: number
}

/** What a title shows at a clip frame. Null between two captions. */
export function titleStateAt(clip: EditorClip, at: FrameClock): TitleState | null {
  const { title } = clipAt(clip, at.frame)

  if (isNil(title)) {
    return null
  }

  const isCaption = !isEmpty(title.cues)
  const cue = cueAt(title, at.frame)

  if (isCaption && isNil(cue)) {
    return null
  }

  const { move, share, isLeaving } = moveAt(title, spanOf(clip, { ...at, cue }))

  const state: TitleState = {
    look: omit(title, TIME_FIELDS),
    lines: [],
    words: map(cue?.words, 'text'),
    activeWord: -1,
    move,
    share: Number(share.toFixed(4)),
    isLeaving,
    loop: title.loop,
    phase: Number(loopPhase(title.loop, at).toFixed(4)),
  }

  if (isNil(cue)) {
    state.lines = title.text.split('\n')
  } else if (title.wordStyle !== 'none') {
    state.activeWord = wordAt(cue, at.frame)
  }

  return state
}

/** Values are shares of the letter size. */
export interface PieceMotion {
  alpha: number
  dx: number
  dy: number
  scale: number

  /** Radians. */
  turn: number
  blur: number
  split: number
}

const REST_PIECE: PieceMotion = { alpha: 1, dx: 0, dy: 0, scale: 1, turn: 0, blur: 0, split: 0 }

/** Goes a little too far and comes back. */
function easeBack(share: number): number {
  const rest = share - 1

  return 1 + 2.7 * rest ** 3 + 1.7 * rest ** 2
}

type MotionChange = Partial<PieceMotion>

/** The whole text at once. `rest` is what is still missing, 1 at the start. */
const BLOCK_MOVES: Partial<Record<TitleMove, (share: number, rest: number) => MotionChange>> = {
  fade: (share) => {
    return { alpha: share }
  },
  rise: (share, rest) => {
    return { alpha: share, dy: rest * 0.8 }
  },
  drop: (share, rest) => {
    return { alpha: share, dy: rest * -0.8 }
  },
  slide: (share, rest) => {
    return { alpha: share, dx: rest * -1 }
  },
  pop: (share) => {
    return { alpha: Math.min(1, share * 3), scale: 0.4 + 0.6 * easeBack(share) }
  },
  zoom: (share, rest) => {
    return { alpha: share, scale: 1 + rest * 0.6 }
  },
  blur: (share, rest) => {
    return { alpha: share, blur: rest * 0.35 }
  },
  spin: (share, rest) => {
    return { alpha: share, turn: rest * -0.35, scale: 1 - rest * 0.3 }
  },
}

function random(seed: number): number {
  const value = Math.sin(seed * 127.1) * 43758.5453

  return value - Math.floor(value)
}

const LOOP_MOVES: Partial<Record<TitleLoop, (phase: number) => MotionChange>> = {
  pulse: (phase) => {
    return { scale: 1 + 0.06 * Math.exp(-5 * phase) }
  },
  float: (phase) => {
    return { dy: Math.sin(phase * Math.PI * 2) * 0.12 }
  },
  shake: (phase) => {
    const turn = phase * Math.PI * 2

    return { dx: Math.sin(turn * 3) * 0.04, dy: Math.cos(turn * 2) * 0.03 }
  },
  swing: (phase) => {
    return { turn: Math.sin(phase * Math.PI * 2) * 0.06 }
  },
  flicker: (phase) => {
    return { alpha: 0.55 + 0.45 * Math.round(random(Math.floor(phase * 12)) + 0.25) }
  },
  glitch: (phase) => {
    const step = Math.floor(phase * 18)
    const isOn = phase < 0.25

    if (!isOn) {
      return {}
    }

    return { dx: (random(step) - 0.5) * 0.12, split: 0.04 + random(step + 7) * 0.08 }
  },
}

/** Softest moment of a moving text, in the middle of the way where it is fastest. */
const MOVING_BLUR = 0.12

function movingBlur(share: number, change: MotionChange): number {
  const isMoving = Object.keys(change).some((key) => {
    return key !== 'alpha' && key !== 'blur'
  })

  return Number(isMoving) * MOVING_BLUR * 4 * share * (1 - share)
}

/** Movement of the text as one block. */
export function blockMotion(state: TitleState): PieceMotion {
  const share = glide(state.share)
  const change = BLOCK_MOVES[state.move]?.(share, 1 - share) ?? {}
  const move = { ...REST_PIECE, ...change }
  const loop = { ...REST_PIECE, ...LOOP_MOVES[state.loop]?.(state.phase) }

  return {
    alpha: move.alpha * loop.alpha,
    dx: move.dx + loop.dx,
    dy: move.dy + loop.dy,
    scale: move.scale * loop.scale,
    turn: move.turn + loop.turn,
    blur: move.blur + loop.blur + movingBlur(state.share, change),
    split: move.split + loop.split,
  }
}

/** The parts that move on their own. */
export function pieceKind(state: TitleState): 'line' | 'word' | 'letter' {
  if (state.move === 'type' || state.move === 'wave' || state.loop === 'wave') {
    return 'letter'
  }

  if (state.move === 'words' || !isEmpty(state.words)) {
    return 'word'
  }

  return 'line'
}

export type PieceKind = ReturnType<typeof pieceKind>

interface PiecePlace {
  index: number
  count: number
}

/** Pieces start one after the other and overlap by this much. */
const PIECE_LENGTH = 0.4

function pieceShare(share: number, place: PiecePlace): number {
  const start = (place.index / Math.max(1, place.count)) * (1 - PIECE_LENGTH)

  return glide(clamp((share - start) / PIECE_LENGTH, 0, 1))
}

/** Movement of one letter or word on top of the block. */
export function pieceMotion(state: TitleState, place: PiecePlace): PieceMotion {
  const { move, share, loop, phase } = state
  const { index, count } = place
  const piece = { ...REST_PIECE }

  if (loop === 'wave') {
    piece.dy = Math.sin(phase * Math.PI * 2 - index * 0.6) * 0.12
  }

  if (move === 'type') {
    piece.alpha = Number(index < share * count)
  }

  if (move === 'words' || move === 'wave') {
    const own = pieceShare(share, place)

    piece.alpha = own
    piece.dy += (1 - own) * 0.5
  }

  return piece
}
