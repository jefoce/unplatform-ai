import type { ToolItemMeta } from '../../src/core/schemas/tool-item-meta'

/**
 * Stored custom tool record from before inputs carried a model id.
 */
export const LEGACY_TOOL_META: ToolItemMeta = {
  role: 'upscale',
  engine: 'custom',
  label: 'Upscale 2x',
  modelId: 'seedvr2-3b',
  endpointId: 'endpoint-one',
  inputs: { scale: 2 },
  sourceTitle: null,
  sourceUploadId: null,
  fps: null,
}
