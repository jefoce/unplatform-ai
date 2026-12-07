'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { isRunActive } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-status'

import { toolRunStatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'

interface ToolRunOverlayProps {
  isCompleted: boolean
  run: ToolRunView | undefined
}

/**
 * Full status overlay with the pending ring over a finished card media.
 * Shows only while a version-adding tool run is active.
 */
export function ToolRunOverlay(props: ToolRunOverlayProps): ReactNode {
  const { isCompleted, run } = props

  if (!isCompleted || isNil(run) || !isRunActive(run.status)) {
    return null
  }

  return (
    <StatusOverlay
      view={toolRunStatusView(run)}
      fill
      className="absolute inset-0 z-10 rounded-[inherit] bg-surface"
    />
  )
}
