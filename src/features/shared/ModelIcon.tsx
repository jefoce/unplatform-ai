'use client'

import { type ReactNode } from 'react'
import { isNil } from 'lodash-es'

import { brandIconDataUri } from '@/core/brand-icons'
import { brandOf } from '@/core/brands'
import { BrandMark } from '@/ui/BrandMark'

interface ModelIconProps {
  modelId: string
  title: string
  size: number
  fallback: ReactNode
  family?: string | null
  className?: string
}

/**
 * Brand icon when the brand ships in the manifest, else the caller's icon.
 */
export function ModelIcon(props: ModelIconProps) {
  const { modelId, title, size, fallback, family = null, className } = props
  const brand = brandOf({ family, id: modelId, title })

  if (isNil(brand) || isNil(brandIconDataUri(brand.key))) {
    return <>{fallback}</>
  }

  return <BrandMark brandKey={brand.key} size={size} className={className} />
}
