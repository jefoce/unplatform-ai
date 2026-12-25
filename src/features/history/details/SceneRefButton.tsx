'use client'

import { Box } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'
import { closeViewers } from '@/features/viewers/close-viewers'
import { Button } from '@/ui/Button'

interface SceneRefButtonProps {
  recordId: string
  recordKind: RecordKind
  uploadId: string
  label: string
}

/** Shown when a reference was made in 3D. Opens the scene as it was for this run. */
export function SceneRefButton(props: SceneRefButtonProps) {
  const { recordId, recordKind, uploadId, label } = props

  const openScene = async (): Promise<void> => {
    // three.js loads only when someone opens a scene.
    const { openSceneRef } = await import('@/features/scene/open-scene-ref')

    closeViewers()
    await openSceneRef({ recordId, recordKind, uploadId })
  }

  const handleOpen = () => {
    void openScene()
  }

  return (
    <Button size="sm" variant="soft" className="self-start" onClick={handleOpen}>
      <Box size={14} aria-hidden />
      {label}
    </Button>
  )
}
