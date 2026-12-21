'use client'

import {
  KEYCHAIN_CANCEL_LABEL,
  KEYCHAIN_FILE_CONFIRM_MESSAGE,
  KEYCHAIN_FILE_CONFIRM_TITLE,
  KEYCHAIN_FILE_SAVE_CONFIRM_MESSAGE,
  KEYCHAIN_SAVE_FILE_CONFIRM_TITLE,
  KEYCHAIN_SAVE_TO_FILE_LABEL,
  KEYCHAIN_SYSTEM_CONFIRM_MESSAGE,
  KEYCHAIN_SYSTEM_CONFIRM_TITLE,
  KEYCHAIN_USE_FILE_CONFIRM_LABEL,
  KEYCHAIN_USE_SYSTEM_CONFIRM_LABEL,
} from '@/core/keychain-copy'
import { confirmAction } from '@/ui/confirm'

export function confirmFileStorage(): Promise<boolean> {
  return confirmAction({
    title: KEYCHAIN_FILE_CONFIRM_TITLE,
    message: KEYCHAIN_FILE_CONFIRM_MESSAGE,
    confirmLabel: KEYCHAIN_USE_FILE_CONFIRM_LABEL,
    cancelLabel: KEYCHAIN_CANCEL_LABEL,
    tone: 'danger',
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
