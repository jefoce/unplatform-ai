import { isNil } from 'lodash-es'

import type { InputSpec } from './node-inputs'
import type { FrameRule, SizeRule } from './node-table'

const FRAME_FIELDS = ['length', 'num_frames', 'video_length', 'frames', 'video_frames']
const SECOND_FIELDS = /^(duration|seconds|video_duration|duration_seconds)$/
const CLIP_LIKE = /LATENT|CONDITIONING|EMBEDS|SETTINGS$|SAMPLES|PIPE|^IMAGE$|^VIDEO$/

/** The field that sets how long a clip gets. */
export interface TimingRule {
  field: string

  /** Position of the saved value, or -1 when it is not known. */
  widget: number
  unit: 'frames' | 'seconds'

  /** The field takes a decimal point. */
  isDecimal: boolean

  /** Frame counts must be mod * n + add. */
  frames: FrameRule | null

  /** What the node accepts, in its own unit. */
  min: number | null
  max: number | null

  /** Seconds between two accepted lengths, null when any is fine. Frames have their own rule. */
  step: number | null
}

interface TimingPorts {
  type: string
  inputs: InputSpec[]
  outputs: string[]
  size: SizeRule | null

  /** The node makes the clip itself, with its own prompt, model or seed. */
  isMaker: boolean
}

function limit(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  return null
}

function limits(input: InputSpec | undefined): Pick<TimingRule, 'min' | 'max'> {
  return { min: limit(input?.options.min), max: limit(input?.options.max) }
}

function frameField(inputs: InputSpec[]): InputSpec | undefined {
  return FRAME_FIELDS.map((name) => {
    return inputs.find((input) => {
      return input.type === 'INT' && input.name === name
    })
  }).find((input) => {
    return !isNil(input)
  })
}

/** Known nodes keep the rule from the table. The description still says what they accept. */
function knownTiming(ports: TimingPorts): TimingRule | null {
  const { inputs, size } = ports

  if (isNil(size?.length)) {
    return null
  }

  return {
    field: 'length',
    widget: size.length,
    unit: 'frames',
    isDecimal: false,
    frames: size.frames ?? null,
    step: null,
    ...limits(frameField(inputs)),
  }
}

/** Trimming nodes and sound nodes have a length too, but it is not the length of the new clip. */
function isClipMaker(ports: TimingPorts): boolean {
  const { type, outputs, size, isMaker } = ports

  const isClip = outputs.some((item) => {
    return CLIP_LIKE.test(item)
  })

  const isPrepared = outputs.includes('LATENT') && outputs.includes('CONDITIONING')

  return isClip && !/audio/i.test(type) && (!isNil(size) || isMaker || isPrepared)
}

function framesTiming(inputs: InputSpec[]): TimingRule | null {
  const count = frameField(inputs)

  if (isNil(count)) {
    return null
  }

  const step = Math.max(1, Number(count.options.step ?? 1))
  const start = Number(count.options.default ?? 1)

  return {
    field: count.name,
    widget: count.widget,
    unit: 'frames',
    isDecimal: false,
    frames: { mod: step, add: start % step },
    step: null,
    ...limits(count),
  }
}

function secondsTiming(inputs: InputSpec[]): TimingRule | null {
  const seconds = inputs.find((input) => {
    return /^(INT|FLOAT)$/.test(input.type) && SECOND_FIELDS.test(input.name)
  })

  if (isNil(seconds)) {
    return null
  }

  return {
    field: seconds.name,
    widget: seconds.widget,
    unit: 'seconds',
    isDecimal: seconds.type === 'FLOAT',
    frames: null,
    step: limit(seconds.options.step),
    ...limits(seconds),
  }
}

/** A clip can also get its length without a size, for example on an online service. */
export function timingFacts(ports: TimingPorts): TimingRule | null {
  const known = knownTiming(ports)

  if (!isNil(known) || !isClipMaker(ports)) {
    return known
  }

  return framesTiming(ports.inputs) ?? secondsTiming(ports.inputs)
}
