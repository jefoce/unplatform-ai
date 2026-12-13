'use client'

import { type CSSProperties, type ReactNode } from 'react'
import { isNil } from 'lodash-es'

import { hasBrandIcon } from '@/core/brand-icons'
import { brandOf } from '@/core/brands'
import { cn } from '@/lib/cn'

interface ModelIconProps {
  modelId: string
  title: string
  size: number
  fallback: ReactNode
  family?: string | null
  isTool?: boolean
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
 * Brand icon when the brand ships in the manifest, else the caller's icon.
 */
export function ModelIcon(props: ModelIconProps) {
  const { modelId, title, size, fallback, family = null, isTool = false, className } = props
  const brand = brandOf({ family, id: modelId, title, isTool })

  if (isNil(brand) || !hasBrandIcon(brand.key)) {
    return <>{fallback}</>
  }

  const src = `/brand-icons/${brand.key}.svg`

  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center text-fg', className)}
      data-brand={brand.key}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="size-full bg-current" style={maskStyle(src)} />
    </span>
  )
}
