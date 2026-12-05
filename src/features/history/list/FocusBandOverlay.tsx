'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { useBlurBand } from './use-blur-band'

interface FocusBandOverlayProps {
  recordId: string
  versionId: string | null
}

/**
 * Glowing focus contour over the viewer stage, faded after the drag ends.
 */
export function FocusBandOverlay(props: FocusBandOverlayProps) {
  const { recordId, versionId } = props
  const band = useBlurBand(recordId, versionId)
  const opacity = band.isVisible ? 'opacity-100' : 'opacity-0'

  if (isNil(band.src)) {
    return null
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- The band is a data URL sized by the server.
    <img
      src={band.src}
      alt=""
      data-blur-focus-band
      className={cn(
        'pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-300',
        opacity,
      )}
    />
  )
}
