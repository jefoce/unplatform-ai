import { MLX_ENDPOINT_ID } from '../endpoints'
import { endpointIdFromPresetId } from '../presets/custom'

const OFFLINE = 'The MLX engine is not running. Restart the app, then try again.'

/**
 * The MLX engine shares its code path with ComfyUI endpoints, and so the texts that name
 * ComfyUI. These say what to do on this Mac instead.
 */
const TEXTS: Readonly<Partial<Record<string, string>>> = {
  'ComfyUI is not reachable.': OFFLINE,
  'ComfyUI is offline': OFFLINE,
  'Checking ComfyUI…': 'Checking the MLX engine…',
  'ComfyUI did not answer in time.': 'The MLX engine did not answer in time. Try again.',
  'This workflow is gone from ComfyUI.':
    'This model is not on this Mac any more. Add it again in Settings, or pick another one.',
  'This workflow changed in ComfyUI. Open it in ComfyUI and save it to update.':
    'This model changed in Settings. Pick it again.',
  'This workflow cannot run in ComfyUI.': 'The MLX engine cannot run this model.',
}

/** A text for the MLX engine. One the list does not know at least never names ComfyUI. */
function mlxText(text: string): string {
  return TEXTS[text] ?? text.replaceAll('ComfyUI', 'MLX')
}

/** A reason in the words of the endpoint it is about. */
export function endpointText(endpointId: string | null, text: string): string {
  if (endpointId !== MLX_ENDPOINT_ID) {
    return text
  }

  return mlxText(text)
}

/** The same, for the model it is about. */
export function presetText(presetId: string, text: string): string {
  return endpointText(endpointIdFromPresetId(presetId), text)
}
