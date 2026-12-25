import { isEmpty, isNil } from 'lodash-es'

import type { InputSpec } from './node-inputs'
import type { FieldRule, SizeRule } from './node-table'
import { timingFacts, type TimingRule } from './timing-facts'

const PROMPT_FIELD = /^(text|prompt|positive|negative|positive_prompt|caption|text_g|t5xxl)$/i
const SEED_FIELD = /^(seed|noise_seed)$/
const LATENT_LIKE = /LATENT|CONDITIONING|EMBEDS|SETTINGS$/

export interface MakerFacts {
  encoder: FieldRule | null
  size: SizeRule | null
  timing: TimingRule | null
  seed: FieldRule | null
  isSampler: boolean

  /** A prompt box on a node that builds text. */
  textBox: FieldRule | null
}

interface NodePorts {
  type: string
  inputs: InputSpec[]
  outputs: string[]
}

/** What a node adds to making a picture: its text, size, seed, or the picture itself. */
export function makerFacts(table: MakerFacts, ports: NodePorts): MakerFacts {
  const { inputs, outputs } = ports
  const size = table.size ?? sizeFacts(inputs, outputs)
  const isMaker = table.isSampler || isSampler(inputs, outputs) || isAllInOne(ports)

  return {
    encoder: table.encoder ?? encoderFacts(ports) ?? ownPrompt(inputs, outputs),
    size,
    timing: timingFacts({ ...ports, size, isMaker }),
    seed: table.seed ?? seedFacts(inputs, outputs),
    isSampler: isMaker,
    textBox: textBoxFacts(inputs, outputs),
  }
}

function encoderFacts(ports: NodePorts): FieldRule | null {
  const { type: name, inputs, outputs } = ports

  const hasEncoder =
    /text_?encode|prompt/i.test(name) ||
    outputs.some((type) => {
      return /^(POSITIVE|NEGATIVE)$/.test(type)
    }) ||
    inputs.some((input) => {
      return /CLIP$|TEXTENCODER|T5/.test(input.type)
    })

  const isConditioning = outputs.some((type) => {
    return /CONDITIONING$|EMBEDS$|^POSITIVE$|^NEGATIVE$/.test(type)
  })

  const field = inputs.find((input) => {
    return input.type === 'STRING' && PROMPT_FIELD.test(input.name)
  })

  if (!hasEncoder || !isConditioning || isNil(field)) {
    return null
  }

  return { field: field.name, widget: field.widget }
}

/** Some packs give prompt text a type of their own, such as STRING_PROMPT. */
function isText(type: string): boolean {
  return type.startsWith('STRING')
}

function textBoxFacts(inputs: InputSpec[], outputs: string[]): FieldRule | null {
  const field = inputs.find((input) => {
    return (
      input.type === 'STRING' &&
      input.widget >= 0 &&
      input.options.multiline === true &&
      /prompt|text|string|value/i.test(input.name) &&
      !/system|negative|template/i.test(input.name)
    )
  })

  if (isNil(field) || !outputs.some(isText)) {
    return null
  }

  return { field: field.name, widget: field.widget }
}

function wholeNumber(inputs: InputSpec[], name: string): InputSpec | undefined {
  return inputs.find((input) => {
    return input.type === 'INT' && input.name === name
  })
}

function sizeFacts(inputs: InputSpec[], outputs: string[]): SizeRule | null {
  const width = wholeNumber(inputs, 'width')
  const height = wholeNumber(inputs, 'height')

  const isLatentMaker = outputs.some((type) => {
    return LATENT_LIKE.test(type)
  })

  if (isNil(width) || isNil(height) || !isLatentMaker) {
    return null
  }

  return { width: width.widget, height: height.widget }
}

function seedFacts(inputs: InputSpec[], outputs: string[]): FieldRule | null {
  const field = inputs.find((input) => {
    return input.type === 'INT' && SEED_FIELD.test(input.name)
  })

  const isPixelMaker = outputs.some((type) => {
    return /LATENT|NOISE|IMAGE|VIDEO|GUIDER|SAMPLES|SETTINGS$/.test(type)
  })

  if (isNil(field) || !isPixelMaker) {
    return null
  }

  return { field: field.name, widget: field.widget }
}

/** A sampler turns a model and noise into latents or pictures. */
function isSampler(inputs: InputSpec[], outputs: string[]): boolean {
  const hasModel = inputs.some((input) => {
    return /MODEL$|GUIDER|PIPE/.test(input.type) && !/UPSCALE|VISION/.test(input.type)
  })

  const hasNoise = inputs.some((input) => {
    return input.type === 'NOISE' || (input.type === 'INT' && SEED_FIELD.test(input.name))
  })

  const isPixelMaker = outputs.some((type) => {
    return /LATENT|IMAGE|SAMPLES/.test(type)
  })

  return hasModel && hasNoise && isPixelMaker && !isEmpty(outputs)
}

const OWN_PROMPT = /^(prompt|positive|positive_prompt|text_prompt|user_prompt)$/i

/**
 * The prompt box of a node that makes the picture itself, such as an online service.
 * A prompt that comes with a mask only says what to look for in a picture.
 */
function ownPrompt(inputs: InputSpec[], outputs: string[]): FieldRule | null {
  const field = inputs.find((input) => {
    return isText(input.type) && OWN_PROMPT.test(input.name)
  })

  const hasSeed = inputs.some((input) => {
    return input.type === 'INT' && SEED_FIELD.test(input.name)
  })

  const hasPicture = inputs.some((input) => {
    return input.type === 'IMAGE'
  })

  const isMaker = outputs.some((type) => {
    return type === 'IMAGE' || type === 'VIDEO' || type === 'LATENT'
  })

  if (isNil(field) || !isMaker || outputs.includes('MASK') || (hasPicture && !hasSeed)) {
    return null
  }

  return { field: field.name, widget: field.widget }
}

/** Makes the picture without a separate model input, or keeps everything in one bundle. */
function isAllInOne(ports: NodePorts): boolean {
  const { type, inputs, outputs } = ports

  if (!isNil(ownPrompt(inputs, outputs))) {
    return true
  }

  return (
    /sampler|generator/i.test(type) &&
    outputs.some((item) => {
      return /PIPE|LATENT|^IMAGE$|^VIDEO$/.test(item)
    })
  )
}
