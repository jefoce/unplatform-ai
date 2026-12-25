'use client'

import type { RecommendedModel } from '@/core/mlx/recommended-models'
import { Chip } from '@/ui/Chip'

interface MlxRecommendedChipProps {
  model: RecommendedModel
  isSelected: boolean
  onSelect: (model: RecommendedModel) => void
}

/** One suggested model. Its versions show below. */
export function MlxRecommendedChip(props: MlxRecommendedChipProps) {
  const { model, isSelected } = props

  const handleSelect = () => {
    props.onSelect(model)
  }

  return (
    <Chip size="sm" aria-pressed={isSelected} onClick={handleSelect}>
      {model.title}
    </Chip>
  )
}
