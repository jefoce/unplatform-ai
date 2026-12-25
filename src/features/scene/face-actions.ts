import { keyedFace } from '@/core/scene/character-body'
import { musclePart, withExpression } from '@/core/scene/face-stretches'
import type { FaceWeights } from '@/core/scene/scene-preset'

import { editBody, faceSelected } from './scene-actions'
import { selectedObject, useSceneStore } from './scene-store'

/** What the selected person shows at the playhead, from the keys alone. */
function currentFace(): FaceWeights {
  const { at, document } = useSceneStore.getState()
  const body = selectedObject()?.body

  if (!body) {
    return {}
  }

  return keyedFace(body, { at, clipSeconds: document.format.seconds })
}

/** Another expression on the same stretched head. */
export function expressionSelected(expression: FaceWeights): void {
  faceSelected(withExpression(currentFace(), expression))
}

/** The normal head again, under the same expression. */
export function resetStretch(): void {
  faceSelected(musclePart(currentFace()))
}

export function changeSoftness(percent: number): void {
  editBody((body) => {
    return { ...body, softness: percent / 100 }
  })
}
