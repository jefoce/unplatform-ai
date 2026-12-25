// @ts-check
import { readFile } from 'node:fs/promises'

/**
 * @typedef {object} Vocabulary
 * @property {string[]} tokens
 * @property {number} blank Id of the token that means "nothing new here"
 */

/** @type {{ path: string, value: Vocabulary } | null} */
let known = null

/**
 * One `token id` pair per line. The file has 8193 lines and is read once.
 * @param {string} path
 * @returns {Promise<Vocabulary>}
 */
export async function readVocabulary(path) {
  if (known?.path === path) {
    return known.value
  }

  /** @type {string[]} */
  const tokens = []

  for (const line of (await readFile(path, 'utf8')).split('\n')) {
    const cut = line.lastIndexOf(' ')

    if (cut > 0) {
      tokens[Number(line.slice(cut + 1))] = line.slice(0, cut)
    }
  }

  const value = { tokens, blank: tokens.indexOf('<blk>') }

  known = { path, value }

  return value
}
