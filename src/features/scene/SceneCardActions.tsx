'use client'

import type { ReactNode } from 'react'

import type { SceneItem } from '@/core/api/scenes'

import {
  duplicateScene,
  openScene,
  removeScene,
  sendScene,
  toggleSceneFavorite,
} from './scene-card-actions'

/** Everything a card can do. */
export interface SceneCardActs {
  onEdit: () => void
  onFavorite: () => void
  onVideo: () => void
  onImage: () => void
  onTimeline: () => void
  onCopy: () => void
  onDelete: () => void
}

interface SceneCardActionsProps {
  scene: SceneItem

  /** Draws the buttons. The feed owns their look, so it stays the one of the Image tab. */
  render: (acts: SceneCardActs) => ReactNode
}

export function SceneCardActions(props: SceneCardActionsProps) {
  const { scene } = props

  const handleEdit = () => {
    openScene(scene)
  }

  const handleFavorite = () => {
    void toggleSceneFavorite(scene)
  }

  const handleVideo = () => {
    void sendScene(scene, 'video')
  }

  const handleImage = () => {
    void sendScene(scene, 'image')
  }

  const handleTimeline = () => {
    void sendScene(scene, 'timeline')
  }

  const handleCopy = () => {
    void duplicateScene(scene)
  }

  const handleDelete = () => {
    void removeScene(scene)
  }

  return props.render({
    onEdit: handleEdit,
    onFavorite: handleFavorite,
    onVideo: handleVideo,
    onImage: handleImage,
    onTimeline: handleTimeline,
    onCopy: handleCopy,
    onDelete: handleDelete,
  })
}
