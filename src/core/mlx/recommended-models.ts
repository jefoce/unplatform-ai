import type { MlxModelKind } from './mlx-layouts'

export interface RecommendedModel {
  repoId: string

  /** Pinned commit, so a later change in the repo cannot reach users unseen. */
  revision: string
  title: string
  kind: MlxModelKind
}

/**
 * Shown first in the install window. Any other link goes through the same check.
 */
export const RECOMMENDED_MODELS: readonly RecommendedModel[] = [
  {
    repoId: 'mflux-community/flux2-klein-4b-mflux-q4',
    revision: '794cd159538149ad9830848508c31f0ea7088e58',
    title: 'FLUX.2 klein',
    kind: 'image',
  },
  {
    repoId: 'mflux-community/flux-3-image-klein-mflux-q4',
    revision: '79c0034de040c460e9685bf0127f40af042a2abe',
    title: 'FLUX 3 Image klein',
    kind: 'image',
  },
  {
    repoId: 'mflux-community/qwen-image-2-1-turbo-mflux-q4',
    revision: '84970354375db04f65d3cd23ee7890ca11956e37',
    title: 'Qwen-Image-2.1 Turbo',
    kind: 'image',
  },
  {
    repoId: 'mflux-community/krea-2-turbo-mflux-q4',
    revision: 'fa0ba74dc2e50c4288a81216e05487c343196bf7',
    title: 'Krea 2 Turbo',
    kind: 'image',
  },
  {
    repoId: 'VisualInference/Ideogram-4.6-dev-MLX-5bit',
    revision: '911a660af5fd090738f19c85ebdfc479e3e96408',
    title: 'Ideogram 4.6',
    kind: 'image',
  },
  {
    repoId: 'MarceloFSO/ltx-2.5-mlx-q4-fast',
    revision: '281bf05bd23207d6feef708fc2e270f84ba992b5',
    title: 'LTX-2.5',
    kind: 'video',
  },
  {
    repoId: 'AbstractFramework/minimax-h3-4bit',
    revision: '49f35d7c06e79c3be3048e34c5d6ba875a48780f',
    title: 'MiniMax-H3',
    kind: 'video',
  },
]
