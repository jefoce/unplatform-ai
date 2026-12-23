'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { type BrandKey, brandOf } from '@/core/brands'
import { messageOf } from '@/core/errors'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import { type MlxIconKey, UNKNOWN_BASE } from '@/core/mlx/installed-model'
import { MLX_NAME_MAX } from '@/core/mlx/user-preset'
import { addMlxModel, checkMlxRepo } from '@/lib/api/mlx'
import { useBoolean } from '@/lib/use-boolean'

import { isMlxProven, mlxBlockReason } from './mlx-block-reason'
import type { RunMlxAction } from './use-mlx'

function iconOf(title: string): MlxIconKey {
  const key: BrandKey | null = brandOf({ title })?.key ?? null

  return key ?? 'mlx'
}

/** The repo name without its owner, for a model nobody titled. */
function titleOf(repoId: string): string {
  return (repoId.split('/').at(-1) ?? repoId).slice(0, MLX_NAME_MAX)
}

/** Draft of the Add model window: link, check result, name, icon and license. */
export function useMlxAdd(onRun: RunMlxAction) {
  const [link, setLink] = useState('')
  const [check, setCheck] = useState<MlxRepoCheck | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState<MlxIconKey>('mlx')
  const [runAs, setRunAs] = useState(UNKNOWN_BASE)
  const checking = useBoolean(false)
  const license = useBoolean(false)

  const reset = (value: string): void => {
    setLink(value)
    setCheck(null)
    setError(null)
    license.off()
  }

  const runCheck = async (value: string): Promise<void> => {
    reset(value)
    checking.on()

    try {
      const next = await checkMlxRepo(value)
      const title = next.match?.title ?? titleOf(next.repoId)

      setCheck(next)
      setName(title)
      setIcon(iconOf(title))
      setRunAs(next.fallback?.base ?? UNKNOWN_BASE)
    } catch (failure) {
      setError(messageOf(failure, 'Could not check the link'))
    } finally {
      checking.off()
    }
  }

  const select = (value: string): void => {
    void runCheck(value)
  }

  /** `prepare` runs first. When it fails, nothing is added. */
  const add = async (prepare: () => Promise<void>): Promise<boolean> => {
    const revision = check?.revision

    if (isNil(revision)) {
      return false
    }

    const isDone = await onRun(async () => {
      await prepare()

      return addMlxModel({ link, revision, name, icon, hasAcceptedLicense: license.value, runAs })
    })

    if (isDone) {
      reset('')
    }

    return isDone
  }

  const blockReason = mlxBlockReason(check)
  const isProven = isMlxProven(check)
  const isAllowed = !isNil(check) && isNil(blockReason)

  return {
    link,
    check,
    match: check?.match ?? null,
    error: error ?? blockReason,
    name,
    icon,
    isChecking: checking.value,
    isAllowed,
    isProven,
    runAs,
    setRunAs,
    canAdd: isAllowed && license.value && name.trim() !== '',
    license,
    setName,
    setIcon,
    reset,
    select,
    add,
  }
}
