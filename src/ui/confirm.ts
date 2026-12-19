'use client'

import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { isNil } from 'lodash-es'

import type { ConfirmActionOptions } from './confirm-types'
import { ConfirmDialog } from './ConfirmDialog'

interface PendingConfirm {
  id: number
  options: ConfirmActionOptions
  resolve: (value: boolean) => void
}

const pending: PendingConfirm[] = []
let nextId = 1
let root: Root | null = null

function getRoot(): Root {
  if (isNil(root)) {
    const container = document.createElement('div')

    container.dataset.confirmHost = ''

    document.body.append(container)
    root = createRoot(container)
  }

  return root
}

function renderHost(): void {
  const current = pending[0] ?? null

  getRoot().render(
    createElement(ConfirmDialog, {
      key: current?.id ?? 0,
      options: current?.options ?? null,
      onResolve: (isConfirmed: boolean) => {
        settle(current, isConfirmed)
      },
    }),
  )
}

function settle(request: PendingConfirm | null, isConfirmed: boolean): void {
  if (isNil(request) || pending[0] !== request) {
    return
  }

  pending.shift()
  request.resolve(isConfirmed)
  renderHost()
}

/**
 * Asks the user to confirm one action. Renders outside the caller's tree, so
 * non-React callers can await the answer too.
 */
export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return new Promise((resolve) => {
    pending.push({ id: nextId, options, resolve })
    nextId += 1
    renderHost()
  })
}
