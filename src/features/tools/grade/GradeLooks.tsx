'use client'

import useSWR from 'swr'

import { NEUTRAL_GRADE, type PictureStats } from '@/core/grade/grade'
import { BUILTIN_LOOKS, type GradeLookOption, lookNameOf } from '@/core/grade/looks'
import { GRADE_LOOKS_KEY, listGradeLooks } from '@/lib/api/grades'

import type { GradeWorker } from './grade-worker'
import { GradeLookSave } from './GradeLookSave'
import { GradeLookTile } from './GradeLookTile'
import type { GradeDraft } from './use-grade-draft'

interface GradeLooksProps {
  draft: GradeDraft
  worker: GradeWorker | null
  frameStats: PictureStats | null
}

const ORIGINAL: GradeLookOption = { id: 'original', name: 'Original', grade: NEUTRAL_GRADE }

/**
 * Row of looks on the current picture: Original, the built-in ones, then saved ones.
 */
export function GradeLooks(props: GradeLooksProps) {
  const { draft, worker, frameStats } = props
  const { data: saved = [] } = useSWR(GRADE_LOOKS_KEY, listGradeLooks)
  const current = lookNameOf(draft.grade, [...BUILTIN_LOOKS, ...saved])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-6 items-center justify-between px-1 text-xs">
        <span className="text-fg-2">
          Look:{' '}
          <span data-grade-look-name className="text-fg">
            {current}
          </span>
        </span>
        {current === 'Custom' && <GradeLookSave grade={draft.grade} />}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Looks">
        {[ORIGINAL, ...BUILTIN_LOOKS, ...saved].map((option) => {
          return (
            <GradeLookTile
              key={option.id}
              option={option}
              isSelected={option.name === current}
              isSaved={saved.some((item) => {
                return item.id === option.id
              })}
              worker={worker}
              frameStats={frameStats}
              onSelect={draft.onLook}
            />
          )
        })}
      </div>
    </div>
  )
}
