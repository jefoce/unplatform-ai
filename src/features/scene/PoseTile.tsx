'use client'

import { useMemo } from 'react'

import type { PosePreset } from '@/core/scene/scene-preset'

import { poseSelected } from './scene-actions'
import { SceneTile } from './SceneTile'
import type { PictureSource } from './thumbnails'
import { deleteSaved } from './user-library-store'

interface PoseTileProps {
  preset: PosePreset
  isActive: boolean
  isSaved: boolean
}

export function PoseTile(props: PoseTileProps) {
  const { preset, isActive, isSaved } = props
  const { id, title, pose } = preset

  const source = useMemo((): PictureSource => {
    return { kind: 'pose', pose }
  }, [pose])

  const handlePick = () => {
    poseSelected(pose)
  }

  const handleDelete = () => {
    deleteSaved('poses', id)
  }

  const onDelete = isSaved ? handleDelete : undefined

  return (
    <SceneTile
      title={title}
      pictureId={`pose:${id}`}
      source={source}
      isActive={isActive}
      onPick={handlePick}
      onDelete={onDelete}
    />
  )
}
