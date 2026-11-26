export interface ConfirmActionOptions {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string
  tone?: 'default' | 'danger'
}

/**
 * Asks the user to confirm one action.
 * The controls group implements it.
 */
export function confirmAction(_options: ConfirmActionOptions): Promise<boolean> {
  throw new Error('TODO: round 8 confirmAction')
}
