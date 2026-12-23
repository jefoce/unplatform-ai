'use client'

import { Check } from 'lucide-react'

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
    <Chip size="sm" title={recipe.repoId} disabled={isInstalled} onClick={handleSelect}>
      {recipe.title}
      {isInstalled && <Check size={12} aria-label="Installed" />}
    </Chip>
  )
}
