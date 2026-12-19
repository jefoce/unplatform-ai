import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { expect } from 'vitest'

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void

  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })

  return { promise, resolve, reject }
}

export function dialogButton(dialog: HTMLElement, name: string): HTMLElement {
  return within(dialog).getByRole('button', { name: new RegExp(name) })
}

export async function clickDialogButton(name: string): Promise<void> {
  const dialog = await screen.findByRole('dialog')

  fireEvent.click(dialogButton(dialog, name))
}

export async function waitForDialogClosed(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
}

export async function cancelOpenDialog(): Promise<void> {
  const dialog = screen.queryByRole('dialog')

  if (isNil(dialog)) {
    return
  }

  fireEvent.click(dialogButton(dialog, 'Cancel'))
  await waitForDialogClosed()
}
