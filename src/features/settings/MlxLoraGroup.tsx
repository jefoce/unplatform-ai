'use client'

import { isEmpty } from 'lodash-es'

import { loraIdOf } from '@/core/mlx/installed-id'
import type { MlxModelView } from '@/core/mlx/installed-model'
import type { PopularLora } from '@/core/mlx/popular-loras'

import { MlxRecipeChip } from './MlxRecipeChip'

interface MlxLoraGroupProps {
  title: string
  loras: readonly PopularLora[]
  installed: readonly MlxModelView[]
  onSelect: (lora: PopularLora) => void
}

/** One titled row of pinned LoRAs, one click each. */
export function MlxLoraGroup(props: MlxLoraGroupProps) {
  if (isEmpty(props.loras)) {
    return null
  }

  return (
    <div className="space-y-2">
      <p className="text-xxs text-fg-2">{props.title}</p>
      <div className="flex flex-wrap gap-1.5">
        {props.loras.map((lora) => {
          const id = loraIdOf(lora.repoId, lora.path)

          const isInstalled = props.installed.some((item) => {
            return item.repoId === lora.repoId && item.loraPath === lora.path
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
