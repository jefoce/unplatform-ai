'use client'

import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { isNil } from 'lodash-es'

import { ConfirmDialog } from './ConfirmDialog'

export interface ConfirmActionOptions {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string
  tone?: 'default' | 'danger'
}

interface PendingConfirm {
  options: ConfirmActionOptions
  resolve: (value: boolean) => void
}

const pending: PendingConfirm[] = []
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
    createElement(ConfirmDialog, { options: current?.options ?? null, onResolve: settle }),
  )
}

function settle(isConfirmed: boolean): void {
  const current = pending.shift()

  current?.resolve(isConfirmed)
  renderHost()
}

/**
 * Asks the user to confirm one action. Renders outside the caller's tree, so
 * non-React callers can await the answer too.
 */
export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return new Promise((resolve) => {
    pending.push({ options, resolve })
    renderHost()
  })
}
