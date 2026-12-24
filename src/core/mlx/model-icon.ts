import { isNil } from 'lodash-es'

import type { MlxIconKey } from './installed-model'

/** Who made an original model, by the owner of its Hugging Face repo in lower case. */
const OWNER_ICONS: Readonly<Partial<Record<string, MlxIconKey>>> = {
  baidu: 'baidu',
  'black-forest-labs': 'bfl',
  briaai: 'briaai',
  'comfy-org': 'comfyui',
  'ideogram-ai': 'ideogram',
  inclusionai: 'antgroup',
  krea: 'krea',
  lightricks: 'lightricks',
  minimaxai: 'minimax',
  qwen: 'qwen',
  sensenova: 'sensenova',
  'tongyi-mai': 'alibaba',
}

/** Icon a new model starts with. The plain mark stands for a maker the icon set does not have. */
export function iconOfBase(base: string | null): MlxIconKey {
  if (isNil(base)) {
    return 'mlx'
  }

  const [owner = ''] = base.toLowerCase().split('/')

  return OWNER_ICONS[owner] ?? 'mlx'
}
