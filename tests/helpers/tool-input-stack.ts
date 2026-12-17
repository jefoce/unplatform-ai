import type { EditStack } from '../../src/core/schemas/edit-stack'

/**
 * Two visible versions and one hidden version.
 */
export const TOOL_INPUT_STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'v1',
  versions: [
    {
      id: 'v1',
      parentId: null,
      toolId: 'upscale',
      file: 'edits/record-1/v1.png',
      width: 64,
      height: 64,
      hasAlpha: false,
      label: 'Original',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    },
    {
      id: 'v2',
      parentId: 'v1',
      toolId: 'upscale',
      file: 'edits/record-1/v2.png',
      width: 64,
      height: 64,
      hasAlpha: false,
      label: 'Upscale',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    },
    {
      id: 'v3',
      parentId: 'v1',
      toolId: 'mask_apply',
      file: 'edits/record-1/v3.png',
      width: 64,
      height: 64,
      hasAlpha: false,
      label: 'Mask edit',
      createdAt: '2026-01-02T00:00:00.000Z',
      status: 'completed',
      hidden: true,
    },
  ],
}
