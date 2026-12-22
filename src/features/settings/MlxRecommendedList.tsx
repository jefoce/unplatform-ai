'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { RECOMMENDED_MODELS, type RecommendedModel } from '@/core/mlx/recommended-models'

import { MlxBuildRow } from './MlxBuildRow'
import { MlxRecommendedChip } from './MlxRecommendedChip'

interface MlxRecommendedListProps {
  selected: string
  installed: readonly MlxModelView[]
  onSelect: (repoId: string) => void
}

/** Suggested models, each with the versions one can choose from. */
export function MlxRecommendedList(props: MlxRecommendedListProps) {
  const [model, setModel] = useState<RecommendedModel | null>(null)

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {RECOMMENDED_MODELS.map((item) => {
          return (
            <MlxRecommendedChip
              key={item.title}
              model={item}
              isSelected={item.title === model?.title}
              onSelect={setModel}
            />
          )
        })}
      </div>
      {!isNil(model) && (
        <div className="space-y-0.5 rounded-card glass-control p-1.5">
          <p className="px-3 py-1 text-xxs text-fg-2">
            More bits look closer to the original and need more memory. 8 bit is usually very close
            to it.
          </p>
          {model.builds.map((build) => {
            const isInstalled = props.installed.some((item) => {
              return item.repoId.toLowerCase() === build.repoId.toLowerCase()
            })

            return (
              <MlxBuildRow
                key={build.repoId}
                build={build}
                isSelected={build.repoId === props.selected}
                isInstalled={isInstalled}
                onSelect={props.onSelect}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
