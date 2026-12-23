type ConfirmTone = 'default' | 'danger'

export interface ConfirmActionOptions {
  label?: string
  title: string
  message?: string
  confirmLabel: string
  cancelLabel: string
  tone?: ConfirmTone
  isCompact?: boolean
  keepPanels?: boolean
  onConfirm?: () => Promise<boolean>
}
