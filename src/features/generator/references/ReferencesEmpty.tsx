'use client'

import { KIND_PLURAL } from '@/core/media/media-kinds'
import { MEDIA_KINDS } from '@/core/media/media-types'
import type { VideoPreset } from '@/core/presets/video/types'
import { joinWords } from '@/core/text'
import { cn } from '@/lib/cn'

import { REFERENCE_ICONS } from './reference-icons'

interface ReferencesEmptyProps {
  preset: VideoPreset
  onPick: () => void
}

/** Empty state shown when no references are attached. */
export function ReferencesEmpty(props: ReferencesEmptyProps) {
  const { preset } = props

  const kinds = MEDIA_KINDS.filter((kind) => {
    return preset.references[kind] > 0
  })

  return (
    <button
      type="button"
      onClick={props.onPick}
      data-landmark="references-empty"
      className="flex h-36 w-full flex-col items-center justify-center concentric border border-line glass-control p-4"
    >
      <span className="mb-3 flex">
        {REFERENCE_ICONS.map((Icon, index) => {
          return (
            <span
              /* eslint-disable-next-line react/no-array-index-key -- static list */
              key={index}
              className={cn(
                'flex size-9 items-center justify-center rounded-full border border-white/50 glass text-fg-2 linux:bg-surface-2',
                index > 0 && '-mx-1',
              )}
            >
              <Icon size={16} />
            </span>
          )
        })}
      </span>
      <span className="text-sm font-medium text-fg-2">Add references</span>
      <span className="mt-1 text-xs font-medium text-fg-2">
        Up to{' '}
        {joinWords(
          kinds.map((kind) => {
            return `${preset.references[kind]} ${KIND_PLURAL[kind]}`
          }),
          'and',
        )}
      </span>
    </button>
  )
}
