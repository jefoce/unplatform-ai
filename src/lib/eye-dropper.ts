import { isNil } from 'lodash-es'

import { hexOf } from '@/core/media/hsv'

interface PickedColor {
  sRGBHex: string
}

interface EyeDropperTool {
  open: () => Promise<PickedColor>
}

type EyeDropperMaker = new () => EyeDropperTool

interface DropperWindow {
  EyeDropper?: EyeDropperMaker
}

function maker(): EyeDropperMaker | null {
  if (typeof window === 'undefined') {
    return null
  }

  return (window as DropperWindow).EyeDropper ?? null
}

/** Safari and the Mac app have no eyedropper for web pages. */
export function hasEyeDropper(): boolean {
  return !isNil(maker())
}

/** Color of a spot anywhere on the screen, or null when the person pressed Escape. */
export async function pickScreenColor(): Promise<string | null> {
  const EyeDropper = maker()

  if (isNil(EyeDropper)) {
    return null
  }

  try {
    const { sRGBHex } = await new EyeDropper().open()

    return hexOf(sRGBHex)
  } catch {
    return null
  }
}
