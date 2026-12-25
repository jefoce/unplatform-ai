'use client'

import { useCallback } from 'react'
import { isNil } from 'lodash-es'
import { ImagePlus, X } from 'lucide-react'

import type { GradeMatch, PictureStats } from '@/core/grade/grade'
import { GRADE_PREVIEW_PX } from '@/core/grade/preview'
import { GRADE_AMOUNT } from '@/core/grade/sliders'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { openToolInputPicker } from '@/features/media-picker/tool-input/tool-input-picker'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { IconButton } from '@/ui/IconButton'
import { SliderRow } from '@/ui/SliderRow'

import { drawFrame, loadPicture } from './grade-frame'
import { mediaSrcOf } from './grade-media'
import type { GradeWorker } from './grade-worker'

interface GradeMatchRowProps {
  match: GradeMatch | null
  sourceStats: PictureStats | null
  worker: GradeWorker | null
  onChange: (match: GradeMatch | null) => void
}

const ANCHOR_KEY = 'grade-match'

const DEFAULT_AMOUNT = 70

async function measurePicked(input: ToolModeInput, worker: GradeWorker): Promise<PictureStats> {
  const image = await loadPicture(await mediaSrcOf(input))
  const size = { width: image.naturalWidth, height: image.naturalHeight }

  return worker.measure(drawFrame({ source: image, size, shortSide: GRADE_PREVIEW_PX.slow }))
}

/**
 * Picks a picture whose color mood the grade copies, and how much of it.
 */
export function GradeMatchRow(props: GradeMatchRowProps) {
  const { match, sourceStats, worker } = props

  const handleRef = useCallback((element: HTMLDivElement | null) => {
    if (isNil(element)) {
      return
    }

    return registerPickerAnchor(ANCHOR_KEY, element)
  }, [])

  const handlePicked = (input: ToolModeInput): void => {
    if (isNil(worker) || isNil(sourceStats)) {
      return
    }

    void measurePicked(input, worker)
      .then((reference) => {
        props.onChange({ amount: match?.amount ?? DEFAULT_AMOUNT, reference, source: sourceStats })
      })
      .catch(toastError)
  }

  const handlePick = (): void => {
    openToolInputPicker({ mediaKind: 'image', anchorKey: ANCHOR_KEY, onPick: handlePicked })
  }

  const handleAmount = (amount: number): void => {
    if (!isNil(match)) {
      props.onChange({ ...match, amount })
    }
  }

  const handleRemove = (): void => {
    props.onChange(null)
  }

  return (
    <div ref={handleRef} data-grade-match className="flex items-center gap-2">
      {isNil(match) && (
        <Button variant="soft" className="w-full text-xs" onClick={handlePick}>
          <ImagePlus size={14} aria-hidden />
          Match a picture
        </Button>
      )}
      {!isNil(match) && (
        <>
          <div className="min-w-0 flex-1">
            <SliderRow
              label="Match"
              value={match.amount}
              {...GRADE_AMOUNT}
              defaultValue={DEFAULT_AMOUNT}
              onChange={handleAmount}
            />
          </div>
          <IconButton label="Change match picture" onClick={handlePick}>
            <ImagePlus size={14} aria-hidden />
          </IconButton>
          <IconButton label="Remove match" onClick={handleRemove}>
            <X size={14} aria-hidden />
          </IconButton>
        </>
      )}
    </div>
  )
}
