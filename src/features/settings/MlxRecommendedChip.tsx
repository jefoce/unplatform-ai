'use client'

import type { RecommendedModel } from '@/core/mlx/recommended-models'
import { Chip } from '@/ui/Chip'

interface MlxRecommendedChipProps {
  model: RecommendedModel
  isSelected: boolean
  onSelect: (repoId: string) => void
}

/** One pinned model that fills the link and checks it. */
export function MlxRecommendedChip(props: MlxRecommendedChipProps) {
  const { model, isSelected } = props

  const handleSelect = () => {
    props.onSelect(model.repoId)
  }

  return (
    <Chip aria-pressed={isSelected} onClick={handleSelect}>
      {model.title}
    </Chip>
  )
}
