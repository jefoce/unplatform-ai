'use client'

import { useState } from 'react'

import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import { MLX_MEMORY_LIMIT_MIN_GB } from '@/core/mlx/memory-limit'
import { setMlxMemoryLimit } from '@/lib/api/mlx'
import { Slider } from '@/ui/Slider'

import type { RunMlxAction } from './use-mlx'

const GB = 1_000_000_000

interface MlxMemoryLimitProps {
  status: MlxStatusResponse
  onRun: RunMlxAction
}

/** Memory one model may use. At the right end the app uses all this Mac can give. */
export function MlxMemoryLimit(props: MlxMemoryLimitProps) {
  const { memoryLimitBytes, memoryMaxBytes } = props.status
  const max = Math.max(Math.floor(memoryMaxBytes / GB), MLX_MEMORY_LIMIT_MIN_GB)
  const saved = Math.min(Math.floor(memoryLimitBytes / GB), max)
  const [draft, setDraft] = useState<number | null>(null)
  const value = draft ?? saved
  const suffix = value === max ? ' (all this Mac can give)' : ''

  const handleCommit = (next: number) => {
    const memoryLimitGb = next === max ? null : next

    void props
      .onRun(() => {
        return setMlxMemoryLimit({ memoryLimitGb })
      })
      .then(() => {
        setDraft(null)
      })
  }

  return (
    <div data-mlx-memory-limit className="space-y-1">
      <p className="text-xs text-fg">
        Memory limit: {value} GB{suffix}
      </p>
      <Slider
        value={value}
        min={MLX_MEMORY_LIMIT_MIN_GB}
        max={max}
        ariaLabel="Memory limit in GB"
        onValueChange={setDraft}
        onValueCommit={handleCommit}
      />
      <p className="text-xxs text-fg-2">
        Most models that need more can be read from the SSD while they run. That can take longer.
        The limit is a target: a run can go a little above it, and the app asks before it goes far.
      </p>
    </div>
  )
}
