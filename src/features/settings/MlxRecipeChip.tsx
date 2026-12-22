'use client'

import type { LoraRecipe } from '@/core/mlx/lora-recipes'
import { Chip } from '@/ui/Chip'

interface MlxRecipeChipProps {
  recipe: LoraRecipe
  onSelect: (recipe: LoraRecipe) => void
}

/** A speed LoRA documented for this model. */
export function MlxRecipeChip(props: MlxRecipeChipProps) {
  const { recipe } = props

  const handleSelect = () => {
    props.onSelect(recipe)
  }

  return (
    <Chip title={recipe.note} onClick={handleSelect}>
      {recipe.title}
    </Chip>
  )
}
