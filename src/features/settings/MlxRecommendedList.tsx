import { RECOMMENDED_MODELS } from '@/core/mlx/recommended-models'

import { MlxRecommendedChip } from './MlxRecommendedChip'

interface MlxRecommendedListProps {
  selected: string
  onSelect: (repoId: string) => void
}

/** Pinned models, one click each. */
export function MlxRecommendedList(props: MlxRecommendedListProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {RECOMMENDED_MODELS.map((model) => {
        return (
          <MlxRecommendedChip
            key={model.repoId}
            model={model}
            isSelected={model.repoId === props.selected}
            onSelect={props.onSelect}
          />
        )
      })}
    </div>
  )
}
