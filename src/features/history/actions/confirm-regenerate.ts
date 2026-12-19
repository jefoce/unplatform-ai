import { confirmDeleteAction } from './confirm-delete'

interface ConfirmRegenerateParams {
  description: string
  onConfirm: () => Promise<void>
}

/**
 * Paid resubmit confirmation, same alert as delete without the danger tone.
 */
export async function confirmRegenerateAction(params: ConfirmRegenerateParams): Promise<void> {
  const { description, onConfirm } = params

  await confirmDeleteAction({
    label: 'Regenerate',
    title: 'Regenerate?',
    description,
    confirmLabel: 'Regenerate',
    isDanger: false,
    successMessage: null,
    onConfirm,
  })
}
