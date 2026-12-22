'use client'

import type { RecommendedBuild } from '@/core/mlx/recommended-models'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'

interface MlxBuildRowProps {
  build: RecommendedBuild
  isSelected: boolean
  isInstalled: boolean
  onSelect: (repoId: string) => void
}

const FULL_BITS = 16

/** One version of a model: bits, size, and whether it is already here. */
export function MlxBuildRow(props: MlxBuildRowProps) {
  const { build, isSelected, isInstalled } = props
  const isFull = build.bits === FULL_BITS
  const label = isFull ? 'Full precision' : `${build.bits} bit`

  const handleSelect = () => {
    props.onSelect(build.repoId)
  }

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      disabled={isInstalled}
      data-mlx-build={build.bits}
      onClick={handleSelect}
      className={cn(
        'flex w-full items-center justify-between rounded-control px-3 py-1.5 text-xs text-fg hover:bg-hover disabled:text-fg-3',
        isSelected && 'bg-hover-strong',
      )}
    >
      <span>{label}</span>
      <span className="text-fg-2">
        {isInstalled && 'Installed · '}
        {formatBytes(build.bytes)}
      </span>
    </button>
  )
}
