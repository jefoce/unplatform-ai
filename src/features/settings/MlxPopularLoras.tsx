'use client'

import { groupBy, isEmpty } from 'lodash-es'
import { KeyRound } from 'lucide-react'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { popularLorasOf } from '@/core/mlx/lora-recipes'
import { LORA_GROUPS, type LoraGroup, type PopularLora } from '@/core/mlx/popular-loras'

import { MlxLoraGroup } from './MlxLoraGroup'

const GROUP_TITLES = {
  reference: 'References: let the model see your own pictures',
  speed: 'Faster, fewer steps. Use one at a time.',
  realism: 'Realism',
  detail: 'Quality and detail',
  style: 'Styles',
  camera: 'Camera',
  motion: 'Motion and faces',
  tool: 'Editing tools',
} satisfies Record<LoraGroup, string>

interface MlxPopularLorasProps {
  base: string
  installed: readonly MlxModelView[]
  onSelect: (lora: PopularLora) => void
}

/** Pinned popular LoRAs that fit this model, by what they do. */
export function MlxPopularLoras(props: MlxPopularLorasProps) {
  const popular = popularLorasOf(props.base)

  if (isEmpty(popular)) {
    return null
  }

  const groups = groupBy(popular, 'group')

  const hasKeyed = popular.some((lora) => {
    return lora.needsKey
  })

  return (
    <div className="space-y-3">
      {LORA_GROUPS.map((group) => {
        return (
          <MlxLoraGroup
            key={group}
            title={GROUP_TITLES[group]}
            loras={groups[group] ?? []}
            installed={props.installed}
            onSelect={props.onSelect}
          />
        )
      })}
      {hasKeyed && (
        <p className="flex items-center gap-1.5 text-xxs text-fg-2">
          <KeyRound size={12} aria-hidden /> Needs your own Civitai or Hugging Face account. Connect
          it in Settings.
        </p>
      )}
    </div>
  )
}
