import 'server-only'

import { engineRecordId } from './tools/onnx/engine-context'

/**
 * Keeps the server up after a stray rejection and names the tool it came from.
 */
export function registerUnhandledRejectionHandler(): void {
  process.on('unhandledRejection', (reason) => {
    const toolId = engineRecordId() ?? 'unknown'

    console.error(`[unplatform-ai] unhandled rejection in tool ${toolId}`, reason)
  })
}
