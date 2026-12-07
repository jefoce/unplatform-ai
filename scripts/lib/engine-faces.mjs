// @ts-check
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Real photo with one face, shared by the smoke and its focused test.
 */
export const FACE_FIXTURE = path.join(ROOT, 'tests/fixtures/engines/photo.jpg')

/**
 * 16:9 photo with one clear 3/4 face, the shape that exposed the square squeeze.
 */
export const FACE_FIXTURE_16X9 = path.join(ROOT, 'tests/fixtures/engines/face-16x9.jpg')

/**
 * Fewest faces the fixture must yield before the Faces row passes.
 */
export const FACE_MIN_COUNT = 1

/**
 * Check one detector count against the face fixture minimum.
 * @param {number} count
 * @param {string} [file]
 * @returns {{ pass: boolean, detail: string }}
 */
export function faceCountCheck(count, file = FACE_FIXTURE) {
  if (count < FACE_MIN_COUNT) {
    return { pass: false, detail: `no face found on ${path.basename(file)}` }
  }

  return { pass: true, detail: `${count} faces` }
}
