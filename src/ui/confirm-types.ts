type ConfirmTone = 'default' | 'danger'

export interface ConfirmActionOptions {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string
  tone?: ConfirmTone
}
