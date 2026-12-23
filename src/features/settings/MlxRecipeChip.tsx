'use client'

import { Check, KeyRound } from 'lucide-react'

import { linkOfLora } from '@/core/mlx/lora-recipes'
import type { PopularLora } from '@/core/mlx/popular-loras'
import { Chip } from '@/ui/Chip'

interface MlxRecipeChipProps {
  recipe: PopularLora
  isInstalled: boolean
  onSelect: (recipe: PopularLora) => void
}

/** One popular LoRA of this model. */
export function MlxRecipeChip(props: MlxRecipeChipProps) {
  const { recipe, isInstalled } = props

  const handleSelect = () => {
    props.onSelect(recipe)
  }

  return (
    <Chip size="sm" title={linkOfLora(recipe)} disabled={isInstalled} onClick={handleSelect}>
      {recipe.title}
      {recipe.needsKey && !isInstalled && <KeyRound size={12} aria-label="Needs a Civitai key" />}
      {isInstalled && <Check size={12} aria-label="Installed" />}
    </Chip>
  )
}
