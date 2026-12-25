'use client'

import { isEmpty } from 'lodash-es'
import { Volume2, VolumeX } from 'lucide-react'

import { voicesOf } from '@/core/scene/scene-document'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { editScene, useIsStill, useSceneStore } from './scene-store'

function handleToggle(): void {
  editScene('sound', (document) => {
    // Left out while there is sound, so other scenes keep their hash.
    const isMuted = document.isMuted === true ? undefined : true

    return { ...document, isMuted }
  })
}

/** Disabled during a save: that clip keeps the sound it started with. */
interface SoundButtonProps {
  isDisabled: boolean
}

/** Whether voices end up in the saved clip. The lips move either way, and the preview stays audible. */
export function SoundButton(props: SoundButtonProps) {
  const { isDisabled } = props
  const isStill = useIsStill()

  const isMuted = useSceneStore((state) => {
    return state.document.isMuted === true
  })

  const hasVoice = useSceneStore((state) => {
    return !isEmpty(voicesOf(state.document))
  })

  if (isStill || !hasVoice) {
    return null
  }

  const label = isMuted ? 'No sound' : 'With sound'
  const Icon = isMuted ? VolumeX : Volume2

  return (
    <Tooltip content="Sound in the saved clip. The lips move either way">
      <Button
        variant="ghost"
        size="footer"
        aria-pressed={!isMuted}
        disabled={isDisabled}
        onClick={handleToggle}
      >
        <Icon size={14} aria-hidden />
        {label}
      </Button>
    </Tooltip>
  )
}
