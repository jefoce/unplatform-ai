'use client'

import { useMemo } from 'react'

import type { ExpressionPreset } from '@/core/scene/scene-preset'

import { expressionSelected } from './face-actions'
import { SceneTile } from './SceneTile'
import type { PictureSource } from './thumbnails'
import { deleteSaved } from './user-library-store'

interface ExpressionTileProps {
  preset: ExpressionPreset
  isActive: boolean
  isSaved: boolean
}

export function ExpressionTile(props: ExpressionTileProps) {
  const { preset, isActive, isSaved } = props
  const { id, title, weights } = preset

  const source = useMemo((): PictureSource => {
    return { kind: 'face', weights }
  }, [weights])

  const handlePick = () => {
    expressionSelected(weights)
  }

  const handleDelete = () => {
    deleteSaved('expressions', id)
  }

  const onDelete = isSaved ? handleDelete : undefined

  return (
    <SceneTile
      title={title}
      pictureId={`face:${id}`}
      source={source}
      isActive={isActive}
      onPick={handlePick}
      onDelete={onDelete}
    />
  )
}
