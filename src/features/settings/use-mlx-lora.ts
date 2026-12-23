'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { MlxLoraCheck } from '@/core/api/mlx'
import { messageOf } from '@/core/errors'
import { popularLoraOf } from '@/core/mlx/lora-recipes'
import type { PopularLora } from '@/core/mlx/popular-loras'
import { MLX_NAME_MAX } from '@/core/mlx/user-preset'
import { checkMlxLora } from '@/lib/api/mlx'
import { useBoolean } from '@/lib/use-boolean'

function nameOf(repoId: string, path: string): string {
  const recipe = popularLoraOf(repoId, path)
  const file = path.split('/').at(-1)?.replace('.safetensors', '') ?? repoId

  return (recipe?.title ?? file).slice(0, MLX_NAME_MAX)
}

/** Draft of the Add LoRA window: link, chosen file, name and license. */
export function useMlxLora() {
  const [link, setLink] = useState('')
  const [check, setCheck] = useState<MlxLoraCheck | null>(null)
  const [path, setPath] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const checking = useBoolean(false)
  const license = useBoolean(false)

  const reset = (value: string): void => {
    setLink(value)
    setCheck(null)
    setError(null)
    license.off()
  }

  const selectPath = (next: string): void => {
    setPath(next)
    setName(nameOf(check?.repoId ?? '', next))
  }

  const run = async (value: string, wanted: string | null): Promise<void> => {
    reset(value)
    checking.on()

    try {
      const next = await checkMlxLora(value)
      const first = wanted ?? next.files[0]?.path ?? ''

      setCheck(next)
      setPath(first)
      setName(nameOf(next.repoId, first))
    } catch (failure) {
      setError(messageOf(failure, 'Could not read the link'))
    } finally {
      checking.off()
    }
  }

  const selectRecipe = (recipe: PopularLora): void => {
    void run(recipe.repoId, recipe.path)
  }

  const file = check?.files.find((item) => {
    return item.path === path
  })

  return {
    link,
    check,
    path,
    name,
    error,
    file,
    license,
    isChecking: checking.value,
    canAdd: !isNil(file) && license.value && name.trim() !== '',
    setName,
    reset,
    run,
    selectPath,
    selectRecipe,
  }
}
