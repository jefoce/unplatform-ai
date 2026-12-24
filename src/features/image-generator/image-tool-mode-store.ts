'use client'

import { createToolModeStore } from '@/features/shared/tool-mode-store'

/**
 * Tool mode of the image prompt bar. The video panel owns its own,
 * so both workspaces keep their input and tool selection.
 */
export const useImageToolModeStore = createToolModeStore()
