import { SHELL_FRAME } from '@/features/shared/layout'

export const VIDEO_LAYOUT = `${SHELL_FRAME} flex h-dvh gap-2 overflow-hidden py-2 max-compact:h-auto max-compact:flex-col`

export const TIMELINE_LAYOUT = `${SHELL_FRAME} relative flex h-dvh flex-col gap-2 overflow-hidden py-2 max-compact:h-auto`

/** The spot of the tabs in the panel of the Video tab and in the island of the Image tab. */
export const TIMELINE_TABS = 'absolute top-2 left-7.25 z-20'

export const IMAGE_LAYOUT = 'relative h-dvh w-full overflow-hidden'
