// @ts-check

/** Sound per encoder step: a 10 ms hop, made eight times shorter by the encoder. */
const STEP_SEC = 0.08

/** Tokens the decoder may add without moving on. A stuck decoder ends here. */
const TOKENS_PER_STEP_MAX = 10
const STATE_SHAPE = [2, 1, 640]
const WORD_START = '\u2581'

/**
 * @typedef {import('./vocabulary.mjs').Vocabulary} Vocabulary
 *
 * @typedef {object} EncodedSound
 * @property {Float32Array} data Width by steps, one row per feature
 * @property {number} width
 * @property {number} steps
 * @property {number} length Steps with sound in them
 *
 * @typedef {{ id: number, step: number, steps: number }} SpokenToken
 * @typedef {{ text: string, fromSec: number, toSec: number }} SpokenWord
 *
 * @typedef {object} ReadParams
 * @property {typeof import('onnxruntime-node')} ort
 * @property {import('onnxruntime-node').InferenceSession} session
 * @property {EncodedSound} sound
 * @property {Vocabulary} vocabulary
 */

/**
 * @param {Float32Array} scores
 * @param {number} from
 * @param {number} to
 * @returns {number} Place of the highest score, counted from `from`
 */
function best(scores, from, to) {
  let place = from

  for (let at = from + 1; at < to; at += 1) {
    if ((scores[at] ?? 0) > (scores[place] ?? 0)) {
      place = at
    }
  }

  return place - from
}

/**
 * @param {EncodedSound} sound
 * @param {number} step
 * @returns {Float32Array}
 */
function featureAt(sound, step) {
  const { data, width, steps } = sound
  const feature = new Float32Array(width)

  for (let row = 0; row < width; row += 1) {
    feature[row] = data[row * steps + step] ?? 0
  }

  return feature
}

/**
 * Greedy reading of a token-and-duration transducer. For every token the model
 * also says how far to move on, which gives each word its time.
 * @param {ReadParams} params
 * @returns {Promise<SpokenToken[]>}
 */
export async function readTokens(params) {
  const { ort, session, sound, vocabulary } = params
  const { blank } = vocabulary
  const classes = blank + 1
  const empty = () => new ort.Tensor('float32', new Float32Array(2 * 640), STATE_SHAPE)

  /** @type {SpokenToken[]} */
  const tokens = []
  /** @type {import('onnxruntime-node').Tensor} */
  let first = empty()
  /** @type {import('onnxruntime-node').Tensor} */
  let second = empty()
  let last = blank
  let step = 0
  let added = 0

  while (step < sound.length) {
    const output = await session.run({
      encoder_outputs: new ort.Tensor('float32', featureAt(sound, step), [1, sound.width, 1]),
      targets: new ort.Tensor('int32', Int32Array.from([last]), [1, 1]),
      target_length: new ort.Tensor('int32', Int32Array.from([1]), [1]),
      input_states_1: first,
      input_states_2: second,
    })

    const scores = /** @type {Float32Array} */ (output.outputs?.data)
    const id = best(scores, 0, classes)
    let steps = best(scores, classes, scores.length)

    if (id !== blank) {
      tokens.push({ id, step, steps })
      first = output.output_states_1 ?? first
      second = output.output_states_2 ?? second
      last = id
      added += 1
    }

    if (steps === 0 && (id === blank || added >= TOKENS_PER_STEP_MAX)) {
      steps = 1
    }

    if (steps > 0) {
      added = 0
    }

    step += steps
  }

  return tokens
}

/**
 * @param {string} token
 * @returns {boolean}
 */
function isControl(token) {
  return token.startsWith('<') && token.endsWith('>')
}

/**
 * Joins tokens to words. A new word starts with a bar, punctuation sticks to the word before.
 * @param {SpokenToken[]} tokens
 * @param {Vocabulary} vocabulary
 * @returns {SpokenWord[]}
 */
export function tokensToWords(tokens, vocabulary) {
  /** @type {SpokenWord[]} */
  const words = []

  for (const { id, step, steps } of tokens) {
    const token = vocabulary.tokens[id] ?? ''

    if (isControl(token)) {
      continue
    }

    const text = token.replaceAll(WORD_START, '')
    const fromSec = step * STEP_SEC
    const toSec = (step + Math.max(1, steps)) * STEP_SEC
    const word = words.at(-1)

    if (word === undefined || token.startsWith(WORD_START)) {
      words.push({ text, fromSec, toSec })
      continue
    }

    word.text += text

    // A full stop can come seconds after the word, so only letters make a word longer.
    if (/[\p{L}\p{N}]/u.test(text)) {
      word.toSec = toSec
    }
  }

  return words.filter((word) => word.text !== '')
}
