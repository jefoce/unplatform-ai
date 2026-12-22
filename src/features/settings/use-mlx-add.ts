'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { type BrandKey, brandOf } from '@/core/brands'
import { messageOf } from '@/core/errors'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import type { MlxIconKey } from '@/core/mlx/installed-model'
import { addMlxModel, checkMlxRepo } from '@/lib/api/mlx'
import { useBoolean } from '@/lib/use-boolean'

import { mlxBlockReason } from './mlx-block-reason'
import type { RunMlxAction } from './use-mlx'

function iconOf(title: string): MlxIconKey {
  const key: BrandKey | null = brandOf({ title })?.key ?? null

  return key ?? 'mlx'
}

/** Draft of the Add model window: link, check result, name, icon and license. */
export function useMlxAdd(onRun: RunMlxAction) {
  const [link, setLink] = useState('')
  const [check, setCheck] = useState<MlxRepoCheck | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState<MlxIconKey>('mlx')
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
      const title = next.match?.title ?? ''

      setCheck(next)
      setName(title)
      setIcon(iconOf(title))
    } catch (failure) {
      setError(messageOf(failure, 'Could not check the link'))
    } finally {
      checking.off()
    }
  }

  const select = (value: string): void => {
    void runCheck(value)
  }

  const add = async (): Promise<boolean> => {
    const revision = check?.revision

    if (isNil(revision)) {
      return false
    }

    const isDone = await onRun(() => {
      return addMlxModel({ link, revision, name, icon, hasAcceptedLicense: license.value })
    })

    if (isDone) {
      reset('')
    }

    return isDone
  }

  const blockReason = mlxBlockReason(check)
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
    canAdd: isAllowed && license.value && name.trim() !== '',
    license,
    setName,
    setIcon,
    reset,
    select,
    add,
  }
}
