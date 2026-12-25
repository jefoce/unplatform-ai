import { describe, expect, it } from 'vitest'

import { armDepth } from '../src/core/scene/body-contact'
import { restingBody } from '../src/core/scene/body-rest'
import { type CharacterBody, poseAt } from '../src/core/scene/character-body'
import { legDepth } from '../src/core/scene/leg-contact'
import { POSE_PRESETS } from '../src/core/scene/pose-presets'

/** Every ready pose into every other one takes a while: `SCENE_SWEEP=1 pnpm vitest run tests/scene-contact-sweep.test.ts`. */
describe.runIf(process.env.SCENE_SWEEP === '1')('every pair of ready poses', () => {
  it('stays clean at nine moments in between', { timeout: 120_000 }, () => {
    for (const from of POSE_PRESETS) {
      for (const to of POSE_PRESETS) {
        const body: CharacterBody = {
          poseKeys: [
            { at: 0, pose: from.pose },
            { at: 1, pose: to.pose },
          ],
          faceKeys: [{ at: 0, weights: {} }],
          faceLoop: 'none',
          isBlinking: false,
        }

        for (let step = 1; step <= 9; step += 1) {
          const pose = restingBody(poseAt(body, step / 10))

          expect(armDepth(pose), `${from.id} to ${to.id}`).toBeLessThan(0.008)
          expect(legDepth(pose), `${from.id} to ${to.id}`).toBeLessThan(0.005)
        }
      }
    }
  })
})
