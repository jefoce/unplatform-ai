'use client'

import { createToolModeStore } from '@/features/image-generator/tool-mode-store'

/**
 * Tool mode for the video panel. Separate from the image bar so both
 * workspaces keep their own input and tool selection.
 */
export const useVideoToolModeStore = createToolModeStore()
