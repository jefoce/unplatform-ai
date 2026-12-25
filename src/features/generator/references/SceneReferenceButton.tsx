'use client'

import { Box } from 'lucide-react'

import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { Button } from '@/ui/Button'

function handleOpen(): void {
  useSceneBuilderStore.getState().open({
    purpose: 'video',
    source: { kind: 'new', mode: 'clip' },
  })
}

/** Opens the scene builder to make a reference clip or picture. */
export function SceneReferenceButton() {
  return (
    <Button variant="soft" size="sm" className="mt-2 w-full" onClick={handleOpen}>
      <Box size={14} aria-hidden />
      Make in 3D
    </Button>
  )
}
