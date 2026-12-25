import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { BUILD_GROWTH } from '../src/core/scene/build-growth'
import { POSE_PRESETS } from '../src/core/scene/pose-presets'
import { SCENE_LOOK_VERSION } from '../src/core/scene/scene-settings'

const FOLDER = path.join(process.cwd(), 'public/scene')

/** Everything people are drawn from: the files, and the shapes that go with them. */
function drawnFingerprint(): string {
  const hash = createHash('sha256')

  for (const name of fs.readdirSync(FOLDER).toSorted()) {
    hash.update(name).update(fs.readFileSync(path.join(FOLDER, name)))
  }

  return hash
    .update(JSON.stringify([BUILD_GROWTH, POSE_PRESETS]))
    .digest('hex')
    .slice(0, 16)
}

describe('look version', () => {
  it('goes up whenever people are drawn from something else', () => {
    // Failed? Raise SCENE_LOOK_VERSION, then write both new values here. Otherwise an
    // old render counts as the same picture as a new one that looks different.
    expect({ version: SCENE_LOOK_VERSION, drawn: drawnFingerprint() }).toEqual({
      version: 14,
      drawn: '96be26d2b1bccb0e',
    })
  })
})
