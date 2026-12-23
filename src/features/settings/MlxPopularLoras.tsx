'use client'

import { isEmpty } from 'lodash-es'

import { loraIdOf } from '@/core/mlx/installed-id'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { popularLorasOf } from '@/core/mlx/lora-recipes'
import type { PopularLora } from '@/core/mlx/popular-loras'

import { MlxRecipeChip } from './MlxRecipeChip'

interface MlxPopularLorasProps {
  base: string
  installed: readonly MlxModelView[]
  onSelect: (lora: PopularLora) => void
}

/** Pinned popular LoRAs that fit this model, one click each. */
export function MlxPopularLoras(props: MlxPopularLorasProps) {
  const popular = popularLorasOf(props.base)

  if (isEmpty(popular)) {
    return null
  }

  return (
    <div className="space-y-2">
      <p className="text-xxs text-fg-2">Popular for this model</p>
      <div className="flex flex-wrap gap-1.5">
        {popular.map((lora) => {
          const id = loraIdOf(lora.repoId, lora.path)

          const isInstalled = props.installed.some((item) => {
            return item.id === id
          })

          return (
            <MlxRecipeChip
              key={id}
              recipe={lora}
              isInstalled={isInstalled}
              onSelect={props.onSelect}
            />
          )
        })}
      </div>
    </div>
  )
}
