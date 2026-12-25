'use client'

import { useLayoutEffect } from 'react'

import type { SceneRequest } from '@/features/shared/scene-builder-store'

import { cancelStart, startSession } from './scene-session'
import { useSceneStore } from './scene-store'
import { SceneBuilder } from './SceneBuilder'

interface SceneSessionProps {
  request: SceneRequest
  onClose: () => void
  onCancel: () => void
}

/** Loads the requested scene, once per opening. */
export function SceneSession(props: SceneSessionProps) {
  const { request } = props

  const started = useSceneStore((state) => {
    return state.request
  })

  // Nothing is shown until this scene is there, so the one of the last time never flashes.
  useLayoutEffect(() => {
    void startSession(request)

    return cancelStart
  }, [request])

  if (started !== request) {
    return null
  }

  return (
    <SceneBuilder purpose={request.purpose} onClose={props.onClose} onCancel={props.onCancel} />
  )
}
