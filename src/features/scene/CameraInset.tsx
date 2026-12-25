'use client'

import { Video } from 'lucide-react'

import { Button } from '@/ui/Button'

import { setFraming } from './camera-actions'
import { useStageEditor } from './editor-context'
import { INSET_MARGIN } from './scene-stage'
import { useSceneStore } from './scene-store'
import { INSET_SHARE } from './use-scene-stage'

function handleLook(): void {
  useSceneStore.setState({ view: 'shot' })
}

/** Frame and label over the camera picture the canvas draws in the corner. */
export function CameraInset() {
  const editor = useStageEditor()

  const handleShoot = () => {
    if (editor) {
      setFraming(editor.view.framing())
      useSceneStore.setState({ view: 'shot' })
    }
  }

  const margin = `${String(INSET_MARGIN * 100)}cqw`

  return (
    <div className="pointer-events-none absolute inset-0" style={{ containerType: 'size' }}>
      <button
        type="button"
        aria-label="Look through the camera"
        onClick={handleLook}
        className="pointer-events-auto absolute flex items-start border border-fg/50 p-1.5 transition hover:border-fg focus-visible:border-fg"
        style={{
          right: margin,
          bottom: margin,
          width: `${String(INSET_SHARE * 100)}%`,
          height: `${String(INSET_SHARE * 100)}%`,
        }}
      >
        <span className="rounded-chip bg-backdrop px-1.5 py-0.5 text-xxs font-medium text-fg">
          Camera
        </span>
      </button>
      <Button
        size="sm"
        variant="soft"
        className="pointer-events-auto absolute bg-backdrop text-fg"
        style={{ left: margin, bottom: margin }}
        onClick={handleShoot}
      >
        <Video size={14} aria-hidden />
        Shoot from here
      </Button>
    </div>
  )
}
