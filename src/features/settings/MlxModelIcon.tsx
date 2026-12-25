import type { MlxIconKey } from '@/core/mlx/installed-model'
import { BrandMark } from '@/ui/BrandMark'

interface MlxModelIconProps {
  icon: MlxIconKey
  size: number
}

/** The icon the user picked, or the plain MLX mark. */
export function MlxModelIcon(props: MlxModelIconProps) {
  const { icon, size } = props

  if (icon === 'mlx') {
    return <span className="font-mono text-xxs font-medium text-fg">MLX</span>
  }

  return <BrandMark brandKey={icon} size={size} />
}
