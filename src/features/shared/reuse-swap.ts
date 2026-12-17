'use client'

import { createElement, type ReactNode } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { isCustomPresetId } from '@/core/presets/custom'

import { ModelIcon } from './ModelIcon'

const SWAP_DURATION_MS = 8_000

const notifiedDrafts = new Set<string>()

interface ReuseSwapParams {
  draftKey: string
  message: string
  onUndo?: () => void
  presetId?: string
}

interface ToastAction {
  label: string
  onClick: () => void
}

interface ToastOptions {
  duration: number
  action?: ToastAction
  icon?: ReactNode
}

/**
 * Shows the model swap once per draft.
 * Adds an Undo when the caller can restore the old model.
 */
export function showReuseSwap(params: ReuseSwapParams): void {
  const { draftKey, message, onUndo, presetId } = params

  if (notifiedDrafts.has(draftKey)) {
    return
  }

  notifiedDrafts.add(draftKey)

  const options: ToastOptions = {
    duration: SWAP_DURATION_MS,
  }

  if (!isNil(onUndo)) {
    options.action = { label: 'Undo', onClick: onUndo }
  }

  if (!isNil(presetId) && !isCustomPresetId(presetId)) {
    options.icon = createElement(ModelIcon, {
      modelId: presetId,
      title: '',
      size: 16,
      fallback: null,
    })
  }

  toast.info(message, options)
}

/**
 * Test hook: forget the drafts notified in this session.
 */
export function resetReuseSwaps(): void {
  notifiedDrafts.clear()
}
