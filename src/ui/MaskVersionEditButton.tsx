'use client'

import { isNil } from 'lodash-es'
import { Paintbrush } from 'lucide-react'

import type { EditVersion } from '@/core/schemas/edit-stack'
import {
  MASK_EDIT_LABEL,
  MASK_EDIT_UNAVAILABLE,
  requestMaskVersionEdit,
  useMaskVersionTarget,
} from '@/lib/mask-version-edit'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

interface MaskVersionEditButtonProps {
  version: EditVersion
}

/**
 * Brush button on a Mask edit version row.
 */
export function MaskVersionEditButton(props: MaskVersionEditButtonProps) {
  const { version } = props
  const target = useMaskVersionTarget(version)
  const isUnavailable = isNil(target)
  const tooltipContent = isUnavailable ? MASK_EDIT_UNAVAILABLE : MASK_EDIT_LABEL
  const triggerTabIndex = isUnavailable ? 0 : undefined

  const handleEdit = () => {
    if (isNil(target)) {
      return
    }

    requestMaskVersionEdit(target)
  }

  return (
    <Tooltip content={tooltipContent}>
      <span
        data-mask-edit-trigger
        tabIndex={triggerTabIndex}
        aria-disabled={isUnavailable}
        className="inline-flex"
      >
        <Button
          data-edit-slot=""
          size="sm"
          variant="ghost"
          className="size-7 shrink-0 px-0"
          aria-label={MASK_EDIT_LABEL}
          disabled={isUnavailable}
          onClick={handleEdit}
        >
          <Paintbrush size={14} aria-hidden />
        </Button>
      </span>
    </Tooltip>
  )
}
