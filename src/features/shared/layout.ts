import { IMAGE_GRID_GAP, IMAGE_ISLAND_HEIGHT_PX, IMAGE_ISLAND_TOP_PX } from '@/core/constants'

/**
 * Shared shell frame for the video panels and the image island.
 */
export const SHELL_FRAME = 'mx-auto w-full max-w-480 px-4'

/**
 * Image feed top padding: island offset, island height and the first row gap.
 */
export const IMAGE_FEED_TOP_PADDING = IMAGE_ISLAND_TOP_PX + IMAGE_ISLAND_HEIGHT_PX + IMAGE_GRID_GAP
