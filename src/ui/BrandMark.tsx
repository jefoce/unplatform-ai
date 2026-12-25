import { type CSSProperties } from 'react'
import { isNil } from 'lodash-es'

import { brandIconDataUri } from '@/core/brand-icons'
import type { BrandKey } from '@/core/brands'
import { cn } from '@/lib/cn'

interface BrandMarkProps {
  brandKey: BrandKey
  size: number
  className?: string
}

function maskStyle(src: string): CSSProperties {
  return {
    maskImage: `url("${src}")`,
    WebkitMaskImage: `url("${src}")`,
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
    maskSize: 'contain',
    WebkitMaskSize: 'contain',
    maskPosition: 'center',
    WebkitMaskPosition: 'center',
  }
}

/**
 * One brand icon in the text color, or nothing for a brand without an icon.
 */
export function BrandMark(props: BrandMarkProps) {
  const { brandKey, size, className } = props
  const src = brandIconDataUri(brandKey)

  if (isNil(src)) {
    return null
  }

  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center text-fg', className)}
      data-brand={brandKey}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="size-full bg-current" style={maskStyle(src)} />
    </span>
  )
}
