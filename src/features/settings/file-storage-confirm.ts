'use client'

import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { isEmpty, isNil } from 'lodash-es'

import {
  KEYCHAIN_CANCEL_LABEL,
  KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
  KEYCHAIN_SAVE_FILE_CONFIRM_TITLE,
  KEYCHAIN_SAVE_TO_FILE_LABEL,
  KEYCHAIN_SYSTEM_CONFIRM_MESSAGE,
  KEYCHAIN_SYSTEM_CONFIRM_TITLE,
  KEYCHAIN_USE_SYSTEM_CONFIRM_LABEL,
} from '@/core/keychain-copy'
import { confirmAction } from '@/ui/confirm'

import { FileStorageWarningModal } from './FileStorageWarningModal'

interface PendingFileWarning {
  id: number
  isKeychainMove: boolean
  resolve: (value: boolean) => void
}

interface ActiveFileWarning {
  id: number
  container: HTMLDivElement
  root: Root
}

const pending: PendingFileWarning[] = []
let nextId = 1
let active: ActiveFileWarning | null = null

function showNext(): void {
  const current = pending[0]

  if (!isNil(active) || isEmpty(pending) || isNil(current)) {
    return
  }

  const container = document.createElement('div')

  container.dataset.fileStorageWarning = ''
  document.body.append(container)

  const root = createRoot(container)

  active = { id: current.id, container, root }

  const settle = (isUseFile: boolean) => {
    if (isNil(active) || active.id !== current.id) {
      return
    }

    const currentActive = active

    active = null
    pending.shift()
    current.resolve(isUseFile)

    queueMicrotask(() => {
      currentActive.root.unmount()
      currentActive.container.remove()
      showNext()
    })
  }

  root.render(
    createElement(FileStorageWarningModal, {
      key: current.id,
      open: true,
      isKeychainMove: current.isKeychainMove,
      onOpenChange: (isOpen: boolean) => {
        if (!isOpen) {
          settle(false)
        }
      },
      onKeepKeychain: () => {
        settle(false)
      },
      onUseFile: () => {
        settle(true)
      },
    }),
  )
}

interface ConfirmFileStorageParams {
  isKeychainMove?: boolean
}

/**
 * Asks before storing keys in a plain file. Renders outside the caller's tree,
 * so non-React callers can await the answer too.
 */
export function confirmFileStorage(params: ConfirmFileStorageParams = {}): Promise<boolean> {
  return new Promise((resolve) => {
    pending.push({
      id: nextId,
      isKeychainMove: params.isKeychainMove === true,
      resolve,
    })

    nextId += 1
    showNext()
  })
}

export function confirmFileStorageSave(): Promise<boolean> {
  return confirmAction({
    title: KEYCHAIN_SAVE_FILE_CONFIRM_TITLE,
    message: KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
    confirmLabel: KEYCHAIN_SAVE_TO_FILE_LABEL,
    cancelLabel: KEYCHAIN_CANCEL_LABEL,
    tone: 'danger',
  })
}

export function confirmSystemStorage(): Promise<boolean> {
  return confirmAction({
    title: KEYCHAIN_SYSTEM_CONFIRM_TITLE,
    message: KEYCHAIN_SYSTEM_CONFIRM_MESSAGE,
    confirmLabel: KEYCHAIN_USE_SYSTEM_CONFIRM_LABEL,
    cancelLabel: KEYCHAIN_CANCEL_LABEL,
  })
}
