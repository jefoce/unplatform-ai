'use client'

import { isEmpty, isNil, partition } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { popularLorasOf } from '@/core/mlx/lora-recipes'
import type { PopularLora } from '@/core/mlx/popular-loras'

import { MlxLoraGroup } from './MlxLoraGroup'

interface MlxPopularLorasProps {
  base: string
  installed: readonly MlxModelView[]
  onSelect: (lora: PopularLora) => void
}

/** Pinned popular LoRAs that fit this model, the ones that make it faster first. */
export function MlxPopularLoras(props: MlxPopularLorasProps) {
  const popular = popularLorasOf(props.base)

  if (isEmpty(popular)) {
    return null
  }

  const [speed, styles] = partition(popular, (lora) => {
    return !isNil(lora.steps)
  })

  return (
    <div className="space-y-3">
      <MlxLoraGroup
        title="Faster, fewer steps. Use one at a time."
        loras={speed}
        installed={props.installed}
        onSelect={props.onSelect}
      />
      <MlxLoraGroup
        title="Styles and tools"
        loras={styles}
        installed={props.installed}
        onSelect={props.onSelect}
      />
    </div>
  )
}
