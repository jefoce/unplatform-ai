import { cn } from '@/lib/cn'

import { CHIP_SIZES, CHIP_VARIANTS, type ChipSize, type ChipVariant } from './Chip'

interface StaticChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: ChipVariant
  size?: ChipSize
}

/**
 * Non-interactive chip with the same surface as Chip for fixed status values.
 */
export function StaticChip(props: StaticChipProps) {
  const { variant = 'default', size = 'sm', className, children, ...rest } = props

  return (
    <span
      {...rest}
      className={cn(
        'inline-flex items-center',
        CHIP_SIZES[size],
        CHIP_VARIANTS[variant],
        className,
      )}
    >
      {children}
    </span>
  )
}
