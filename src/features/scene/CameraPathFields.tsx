'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { removeCameraKeys, setCameraEnd, setCameraStart } from './camera-actions'
import { useStageEditor } from './editor-context'
import { PanelSection } from './PanelSection'
import { useSceneStore } from './scene-store'

/** A camera move made by hand: turn the view, set the start, turn it again, set the end. */
export function CameraPathFields() {
  const editor = useStageEditor()

  const hasKeys = useSceneStore((state) => {
    return !isNil(state.document.cameraKeys)
  })

  const handleStart = () => {
    if (editor) {
      setCameraStart(editor.view.framing())
    }
  }

  const handleEnd = () => {
    if (editor) {
      setCameraEnd(editor.view.framing())
    }
  }

  return (
    <PanelSection
      title="Your own move"
      layout="rows"
      action={
        hasKeys && (
          <Button size="sm" variant="ghost" onClick={removeCameraKeys}>
            Remove
          </Button>
        )
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="soft" onClick={handleStart}>
          Start here
        </Button>
        <Button size="sm" variant="soft" onClick={handleEnd}>
          End here
        </Button>
      </div>
      <p className="mt-2 text-xxs text-fg-3">
        Turn the picture, then press a button. Add more stops with K.
      </p>
    </PanelSection>
  )
}
