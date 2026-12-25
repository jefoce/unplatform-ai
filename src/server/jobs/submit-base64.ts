import 'server-only'

import { updateSubmit } from './submit-record'

/**
 * Marks every input as sent inside the request, after a link was refused.
 */
export async function markBase64(id: string): Promise<void> {
  await updateSubmit(id, (record) => {
    const transport = { transport: 'base64' as const }

    const inputsSnapshot = Object.fromEntries(
      Object.entries(record.inputsSnapshot).map(([key, item]) => {
        return [key, { ...item, ...transport }]
      }),
    )

    return { ...record, inputsSnapshot }
  })
}
